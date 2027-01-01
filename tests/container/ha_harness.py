"""Disposable Home Assistant containers for Snugboard proofs.

Standard library only. Everything here uses invented data and binds to
127.0.0.1. Containers are named `snugboard-04-<version>` and are the only
containers this module touches. The container tool is podman, or docker when
podman is missing (override with SNUGBOARD_CONTAINER_CLI).

Typical use:

    inst = start_ha("2026.12.3", scratch_dir)
    try:
        session = onboard(inst)
        ws = inst.ws(session.access_token)
        ...
        ws.close()
    finally:
        inst.stop()
"""

from __future__ import annotations

import base64
import contextlib
import fcntl
import json
import os
import shutil
import socket
import struct
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

# The integration that goes into the container. Normally the one in the repository; the package
# check points SNUGBOARD_COMPONENT_DIR at the unzipped release package instead (0.4.6).
REPO_COMPONENT = Path(
    os.environ.get("SNUGBOARD_COMPONENT_DIR")
    or Path(__file__).resolve().parents[2] / "custom_components" / "snugboard"
)
CONTAINER_CLI = os.environ.get("SNUGBOARD_CONTAINER_CLI") or (
    "podman" if shutil.which("podman") else "docker"
)
IMAGE_TEMPLATE = "ghcr.io/home-assistant/home-assistant:{version}"
CONTAINER_PREFIX = "snugboard-04-"

OWNER_NAME = "Owner One"
OWNER_USERNAME = "owner"
OWNER_PASSWORD = "owner-pass-invented-1"
GUEST_NAME = "Guest Two"
GUEST_USERNAME = "guest"
GUEST_PASSWORD = "guest-pass-invented-2"

MINIMAL_CONFIGURATION = """\
homeassistant:
  name: Snugboard proof
  time_zone: UTC
  unit_system: metric
  latitude: 0
  longitude: 0
  elevation: 0
  currency: EUR
frontend:
http:
"""


# Safeguards for a machine that other people also use (the podman machine has about 2 GiB).
CONTAINER_NAME_PREFIX = "snugboard-"  # any container with this prefix counts as "ours"
MEMORY_LIMIT = "800m"  # a limit for our container, without extra swap
OOM_SCORE_ADJ = "1000"  # if memory runs out, ours is killed first, never somebody else's
# Free memory (MemAvailable) that must be there before a start: the limit above plus a margin.
MIN_AVAILABLE_BYTES = 1200 * 1024 * 1024
LOCK_FILE = Path.home() / ".cache" / "snugboard" / "ha-containers.lock"


class HarnessError(RuntimeError):
    """Raised when a harness step fails."""


class HttpError(HarnessError):
    """Raised for a non-2xx HTTP answer. Carries status and body."""

    def __init__(self, status: int, body: str) -> None:
        super().__init__(f"HTTP {status}: {body[:300]}")
        self.status = status
        self.body = body


@dataclass
class Session:
    """Tokens of one logged-in user."""

    access_token: str
    refresh_token: str | None = None
    expires_in: int | None = None


@dataclass
class HaInstance:
    """A running disposable Home Assistant container."""

    version: str
    name: str
    port: int
    config_dir: Path
    lock_fd: int | None = None

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    @property
    def client_id(self) -> str:
        return f"{self.base_url}/"

    def rest(
        self,
        method: str,
        path: str,
        body: Any = None,
        token: str | None = None,
        form: dict[str, str] | None = None,
        timeout: float = 60,
    ) -> Any:
        """Call the REST API. Returns parsed JSON (or text) and raises HttpError."""
        return http_request(
            method,
            self.base_url + path,
            body=body,
            token=token,
            form=form,
            timeout=timeout,
        )

    def ws(self, access_token: str) -> WsClient:
        """Open an authenticated websocket connection."""
        return WsClient(self.base_url, access_token)

    def logs(self) -> str:
        """Return the container log (stdout and stderr together)."""
        result = subprocess.run(
            [CONTAINER_CLI, "logs", self.name],
            capture_output=True,
            text=True,
            check=False,
        )
        return result.stdout + result.stderr

    def add_integration(self, token: str, domain: str) -> str:
        """Add an integration through the config flow REST API. Returns entry_id."""
        flow = self.rest(
            "POST",
            "/api/config/config_entries/flow",
            body={"handler": domain},
            token=token,
        )
        flow_id = flow["flow_id"]
        if flow.get("type") == "form":
            result = self.rest(
                "POST",
                f"/api/config/config_entries/flow/{flow_id}",
                body={},
                token=token,
            )
        else:
            result = flow
        if result.get("type") != "create_entry":
            raise HarnessError(f"config flow for {domain} did not create an entry: {result}")
        return result["result"]["entry_id"]

    def reload_entry(self, token: str, entry_id: str) -> Any:
        """Reload a config entry through the REST API."""
        return self.rest(
            "POST",
            f"/api/config/config_entries/entry/{entry_id}/reload",
            body={},
            token=token,
        )

    def restart(self, timeout: float = 240) -> None:
        """Restart our own container (a Home Assistant restart) and wait until HTTP answers."""
        result = subprocess.run(
            [CONTAINER_CLI, "restart", "-t", "30", self.name],
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode != 0:
            raise HarnessError(f"restart failed: {result.stderr.strip()}")

        # After onboarding /api/onboarding is gone (404), so ask for /api/: 401 means "up".
        def up() -> bool:
            try:
                self.rest("GET", "/api/")
            except HttpError as err:
                return err.status in (401, 403)
            return True

        wait_for(up, timeout=timeout, interval=3, what=f"HTTP on {self.base_url} after a restart")

    def run_inside(self, script: Path, *args: str) -> tuple[int, str]:
        """Run a Python file with the Python of the container. Returns the exit code and output."""
        result = subprocess.run(
            [CONTAINER_CLI, "exec", "-i", self.name, "python3", "-", *args],
            input=script.read_text(encoding="utf-8"),
            capture_output=True,
            text=True,
            check=False,
            timeout=300,
        )
        return result.returncode, result.stdout + result.stderr

    def read_storage(self, name: str) -> str | None:
        """Read /config/.storage/<name> inside the container (root owns it). None if absent."""
        if "/" in name or name.startswith("."):
            raise HarnessError(f"not a storage file name: {name}")
        result = subprocess.run(
            [CONTAINER_CLI, "exec", self.name, "cat", f"/config/.storage/{name}"],
            capture_output=True,
            text=True,
            check=False,
        )
        return result.stdout if result.returncode == 0 else None

    def list_storage(self) -> list[str]:
        """File names in /config/.storage inside the container."""
        result = subprocess.run(
            [CONTAINER_CLI, "exec", self.name, "ls", "-1", "/config/.storage"],
            capture_output=True,
            text=True,
            check=False,
        )
        return result.stdout.split() if result.returncode == 0 else []

    def stop(self) -> None:
        """Remove the container and its scratch config directory."""
        subprocess.run(
            [CONTAINER_CLI, "rm", "-f", "--volumes", self.name],
            capture_output=True,
            text=True,
            check=False,
        )
        shutil.rmtree(self.config_dir, ignore_errors=True)
        if self.lock_fd is not None:
            os.close(self.lock_fd)  # closing the file frees the lock
            self.lock_fd = None


def http_request(
    method: str,
    url: str,
    body: Any = None,
    token: str | None = None,
    form: dict[str, str] | None = None,
    timeout: float = 60,
) -> Any:
    """Small JSON/form HTTP helper on top of urllib."""
    headers = {"Accept": "application/json"}
    data: bytes | None = None
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded"
    elif body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read().decode()
            status = response.status
    except urllib.error.HTTPError as err:
        raise HttpError(err.code, err.read().decode(errors="replace")) from err
    if status >= 300:
        raise HttpError(status, raw)
    if not raw:
        return None
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return raw


def fetch(
    url: str, accept: str | None = None, method: str = "GET"
) -> tuple[int, dict[str, str], bytes]:
    """A file as a browser asks for it, without a token: status, headers and contents.

    `accept` is the header Accept-Encoding. The contents are what came over the line.
    """
    headers = {} if accept is None else {"Accept-Encoding": accept}
    try:
        request = urllib.request.Request(url, headers=headers, method=method)
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, dict(response.headers), bytes(response.read())
    except urllib.error.HTTPError as err:
        with err:
            return err.code, dict(err.headers), bytes(err.read())


def free_port() -> int:
    """Return a free TCP port on 127.0.0.1."""
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def wait_for(
    check: Callable[[], Any], timeout: float, interval: float = 2.0, what: str = "condition"
) -> Any:
    """Call check() until it returns a truthy value or the timeout passes."""
    deadline = time.monotonic() + timeout
    last_error: Exception | None = None
    while time.monotonic() < deadline:
        try:
            value = check()
            if value:
                return value
        except (HarnessError, OSError) as err:
            last_error = err
        time.sleep(interval)
    raise HarnessError(f"timed out waiting for {what}; last error: {last_error}")


def check_can_start(
    running_names: list[str], available_bytes: int | None, min_bytes: int | None = None
) -> None:
    """Refuse to start a container. Pure decision, tested without containers.

    - Any running container whose name starts with "snugboard-" blocks the start. It may be
      someone else's run, and we never remove a running container.
    - Too little available memory blocks the start. `None` means it could not be measured,
      which also blocks: a start without knowing is how another container got killed.
    """
    min_bytes = MIN_AVAILABLE_BYTES if min_bytes is None else min_bytes
    running = sorted(n for n in running_names if n.startswith(CONTAINER_NAME_PREFIX))
    if running:
        raise HarnessError(
            "refusing to start: another snugboard container is running "
            f"({', '.join(running)}). Wait until that run is done, and ask whoever started it."
        )
    if available_bytes is None:
        raise HarnessError("refusing to start: the available memory could not be measured.")
    if available_bytes < min_bytes:
        raise HarnessError(
            f"refusing to start: {available_bytes // 2**20} MiB memory available, "
            f"at least {min_bytes // 2**20} MiB needed. Another container may be using it."
        )


def _podman_machine_name() -> str | None:
    if CONTAINER_CLI != "podman":
        return None
    result = subprocess.run(
        ["podman", "machine", "list", "--format", "{{.Name}}"],
        capture_output=True,
        text=True,
        check=False,
    )
    names = result.stdout.split()
    return names[0].rstrip("*") if result.returncode == 0 and names else None


def available_memory_bytes() -> int | None:
    """MemAvailable of the machine that runs the containers.

    With a podman machine (macOS) that is the virtual machine, read with a read-only
    command. Otherwise (a Linux CI runner) it is the host.
    """
    machine = _podman_machine_name()
    if machine:
        command = ["podman", "machine", "ssh", machine, "cat", "/proc/meminfo"]
        result = subprocess.run(command, capture_output=True, text=True, check=False)
        text = result.stdout if result.returncode == 0 else ""
    else:
        try:
            text = Path("/proc/meminfo").read_text()
        except OSError:
            return None
    for line in text.splitlines():
        if line.startswith("MemAvailable:"):
            return int(line.split()[1]) * 1024
    return None


def running_container_names() -> list[str]:
    result = subprocess.run(
        [CONTAINER_CLI, "ps", "--format", "{{.Names}}"],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        raise HarnessError(f"cannot list containers: {result.stderr.strip()}")
    return result.stdout.split()


def acquire_run_lock() -> int:
    """Take an exclusive lock for the whole run. The system frees it when the process dies."""
    LOCK_FILE.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(LOCK_FILE, os.O_CREAT | os.O_RDWR, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        os.close(fd)
        raise HarnessError(
            f"refusing to start: another run holds the container lock ({LOCK_FILE})."
        ) from None
    return fd


def start_ha(
    version: str,
    scratch_dir: Path,
    timeout: float = 420,
    extra_configuration: str = "",
    http_configuration: str = "",
    mount_component: bool = True,
    extra_env: tuple[str, ...] = (),
) -> HaInstance:
    """Start a disposable HA container for `version` and wait until HTTP answers.

    Refuses, and changes nothing, when another snugboard container runs, when another run
    holds the lock, or when memory is short (see check_can_start). It never removes a
    running container.
    """
    name = CONTAINER_PREFIX + version.replace(".", "-")
    lock_fd = acquire_run_lock()
    try:
        check_can_start(running_container_names(), available_memory_bytes())
    except BaseException:
        os.close(lock_fd)
        raise
    config_dir = Path(scratch_dir) / f"config-{name}"
    if config_dir.exists():
        shutil.rmtree(config_dir)
    config_dir.mkdir(parents=True)
    configuration = MINIMAL_CONFIGURATION
    if http_configuration:
        configuration = configuration.replace("http:\n", "http:\n" + http_configuration)
    (config_dir / "configuration.yaml").write_text(configuration + extra_configuration)

    port = free_port()
    inst = HaInstance(version=version, name=name, port=port, config_dir=config_dir, lock_fd=lock_fd)
    # Nothing of ours runs now (checked above), so a container with this exact name is a
    # stopped leftover. Remove only that one, and never with force.
    subprocess.run([CONTAINER_CLI, "rm", "--volumes", name], capture_output=True, check=False)
    command = [
        CONTAINER_CLI,
        "run",
        "-d",
        "--name",
        name,
        "--memory",
        MEMORY_LIMIT,
        "--memory-swap",
        MEMORY_LIMIT,
        "--oom-score-adj",
        OOM_SCORE_ADJ,
        "-p",
        f"127.0.0.1:{port}:8123",
        "-e",
        "TZ=UTC",
        "-v",
        f"{config_dir}:/config",
    ]
    for assignment in extra_env:
        command += ["-e", assignment]
    if mount_component:
        # The rehearsal (0.7.2) leaves this out: the install script puts the integration there.
        command += ["-v", f"{REPO_COMPONENT}:/config/custom_components/snugboard:ro"]
    command.append(IMAGE_TEMPLATE.format(version=version))
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode != 0:
        inst.stop()
        raise HarnessError(f"podman run failed: {result.stderr.strip()}")

    try:
        wait_for(
            lambda: inst.rest("GET", "/api/onboarding") is not None,
            timeout=timeout,
            interval=3,
            what=f"HTTP on {inst.base_url}",
        )
    except BaseException:
        inst.stop()  # our own container, started a moment ago, and the lock
        raise
    return inst


def login(inst: HaInstance, username: str, password: str) -> Session:
    """Log in with the Home Assistant username provider and return tokens."""
    flow = inst.rest(
        "POST",
        "/auth/login_flow",
        body={
            "client_id": inst.client_id,
            "handler": ["homeassistant", None],
            "redirect_uri": inst.client_id,
        },
    )
    result = inst.rest(
        "POST",
        f"/auth/login_flow/{flow['flow_id']}",
        body={"client_id": inst.client_id, "username": username, "password": password},
    )
    if result.get("type") != "create_entry":
        raise HarnessError(f"login failed for {username}: {result.get('errors')}")
    return exchange_code(inst, result["result"])


def exchange_code(inst: HaInstance, code: str) -> Session:
    """Exchange an authorization code for tokens."""
    tokens = inst.rest(
        "POST",
        "/auth/token",
        form={
            "grant_type": "authorization_code",
            "code": code,
            "client_id": inst.client_id,
        },
    )
    return Session(
        access_token=tokens["access_token"],
        refresh_token=tokens.get("refresh_token"),
        expires_in=tokens.get("expires_in"),
    )


def onboard(inst: HaInstance) -> Session:
    """Create the owner (administrator) and finish onboarding. Returns owner tokens."""
    created = inst.rest(
        "POST",
        "/api/onboarding/users",
        body={
            "name": OWNER_NAME,
            "username": OWNER_USERNAME,
            "password": OWNER_PASSWORD,
            "client_id": inst.client_id,
            "language": "en",
        },
    )
    session = exchange_code(inst, created["auth_code"])
    inst.rest("POST", "/api/onboarding/core_config", body={}, token=session.access_token)
    inst.rest("POST", "/api/onboarding/analytics", body={}, token=session.access_token)
    inst.rest(
        "POST",
        "/api/onboarding/integration",
        body={
            "client_id": inst.client_id,
            "redirect_uri": inst.client_id + "?auth_callback=1",
        },
        token=session.access_token,
    )
    return session


def save_settings(ws: WsClient, layer: str, settings: dict[str, Any], **more: Any) -> Any:
    """Save a layer on top of what is there now. Returns the whole answer, also a refusal."""
    current = ws.send({"type": "snugboard/settings/get"})["result"]
    message = {"base_revision": current["revisions"][layer], **more, "settings": settings}
    return ws.send({"type": f"snugboard/settings/save_{layer}", **message})


def create_non_admin_user(ws: WsClient) -> str:
    """Create a non-admin user with a Home Assistant login. Returns the user id.

    `ws` must be an authenticated owner (administrator) connection.
    """
    created = ws.call(
        "config/auth/create",
        name=GUEST_NAME,
        group_ids=["system-users"],
    )
    user_id = created["user"]["id"]
    ws.call(
        "config/auth_provider/homeassistant/create",
        user_id=user_id,
        username=GUEST_USERNAME,
        password=GUEST_PASSWORD,
    )
    return user_id


class WsClient:
    """Minimal RFC 6455 client for the Home Assistant websocket API."""

    def __init__(self, base_url: str, access_token: str) -> None:
        parts = urllib.parse.urlsplit(base_url)
        host = parts.hostname or "127.0.0.1"
        port = parts.port or 80
        self._sock = socket.create_connection((host, port), timeout=60)
        self._buf = b""
        self._next_id = 0
        self.events: list[dict[str, Any]] = []
        key = base64.b64encode(os.urandom(16)).decode()
        request = (
            "GET /api/websocket HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n"
            "\r\n"
        )
        self._sock.sendall(request.encode())
        header_end = self._read_until(b"\r\n\r\n")
        status_line = header_end.split(b"\r\n", 1)[0]
        if b" 101 " not in status_line:
            raise HarnessError(f"websocket handshake failed: {status_line!r}")

        hello = self._recv_json()
        if hello.get("type") != "auth_required":
            raise HarnessError(f"unexpected websocket greeting: {hello}")
        self._send_json({"type": "auth", "access_token": access_token})
        answer = self._recv_json()
        if answer.get("type") != "auth_ok":
            raise HarnessError(f"websocket auth failed: {answer}")

    def call(self, type_: str, **fields: Any) -> Any:
        """Send one command and return its result. Raises HarnessError on failure."""
        self._next_id += 1
        message_id = self._next_id
        self._send_json({"id": message_id, "type": type_, **fields})
        while True:
            message = self._recv_json()
            if message.get("type") == "event":
                self.events.append(message)
            if message.get("type") == "result" and message.get("id") == message_id:
                if not message.get("success"):
                    raise HarnessError(f"{type_} failed: {message.get('error')}")
                return message.get("result")

    def send(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Send one command and return its full result message (success or error)."""
        self._next_id += 1
        message_id = self._next_id
        self._send_json({"id": message_id, **payload})
        while True:
            message = self._recv_json()
            if message.get("type") == "event":
                self.events.append(message)
            if message.get("type") == "result" and message.get("id") == message_id:
                return message

    def drain(self, seconds: float) -> None:
        """Collect events that arrive within `seconds`. Stops early if the socket closes."""
        deadline = time.monotonic() + seconds
        try:
            while time.monotonic() < deadline:
                self._sock.settimeout(max(0.05, deadline - time.monotonic()))
                message = self._recv_json()
                if message.get("type") == "event":
                    self.events.append(message)
        except TimeoutError, OSError, HarnessError:
            pass
        finally:
            self._sock.settimeout(60)

    def close(self) -> None:
        with contextlib.suppress(OSError):
            self._send_frame(0x8, b"")
        self._sock.close()

    # Framing helpers

    def _read_until(self, marker: bytes) -> bytes:
        while marker not in self._buf:
            chunk = self._sock.recv(65536)
            if not chunk:
                raise HarnessError("websocket closed during handshake")
            self._buf += chunk
        head, _, self._buf = self._buf.partition(marker)
        return head

    def _read_exact(self, size: int) -> bytes:
        while len(self._buf) < size:
            chunk = self._sock.recv(65536)
            if not chunk:
                raise HarnessError("websocket closed")
            self._buf += chunk
        data, self._buf = self._buf[:size], self._buf[size:]
        return data

    def _recv_frame(self) -> tuple[bool, int, bytes]:
        first, second = self._read_exact(2)
        fin = bool(first & 0x80)
        opcode = first & 0x0F
        length = second & 0x7F
        if length == 126:
            (length,) = struct.unpack(">H", self._read_exact(2))
        elif length == 127:
            (length,) = struct.unpack(">Q", self._read_exact(8))
        mask = self._read_exact(4) if second & 0x80 else None
        payload = self._read_exact(length)
        if mask is not None:
            payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        return fin, opcode, payload

    def _recv_message(self) -> bytes:
        message = b""
        while True:
            fin, opcode, payload = self._recv_frame()
            if opcode == 0x8:
                raise HarnessError("websocket closed by server")
            if opcode == 0x9:
                self._send_frame(0xA, payload)
                continue
            if opcode == 0xA:
                continue
            message += payload
            if fin:
                return message

    def _recv_json(self) -> dict[str, Any]:
        return json.loads(self._recv_message())

    def _send_frame(self, opcode: int, payload: bytes) -> None:
        header = bytearray([0x80 | opcode])
        length = len(payload)
        if length < 126:
            header.append(0x80 | length)
        elif length < 65536:
            header.append(0x80 | 126)
            header += struct.pack(">H", length)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", length)
        mask = os.urandom(4)
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self._sock.sendall(bytes(header) + mask + masked)

    def _send_json(self, obj: dict[str, Any]) -> None:
        self._send_frame(0x1, json.dumps(obj).encode())
