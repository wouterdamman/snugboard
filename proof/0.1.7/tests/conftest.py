"""Part B fixtures: one disposable Home Assistant container per pytest run.

The HA version is chosen with --ha-version (2026.11.0, 2026.12.3 or beta). The
session fixture takes the shared container lock, starts one snugboard-01-* container,
onboards invented users, adds the integration and removes the container and its
volumes in a finally block. The lock is released only if this run took it.
"""

from __future__ import annotations

import subprocess
import sys
import time
from dataclasses import dataclass
from pathlib import Path

import pytest

TESTS_DIR = Path(__file__).resolve().parent
PROOF_DIR = TESTS_DIR.parent
REPO_ROOT = PROOF_DIR.parents[1]
sys.path.insert(0, str(REPO_ROOT / "proof" / "harness"))

import ha_harness as h  # noqa: E402

DOMAIN = "snugboard"
SETTINGS_PREFIX = "snugboard/settings/"
DEFAULT_LOCK = "/private/tmp/claude-501/s/824179737377/scratchpad/lead-0.1/container.lock"
DEFAULT_SCRATCH = "/private/tmp/claude-501/s/824179737377/scratchpad/eng-0.1.7/ha-config"
LOCK_POLL_SECONDS = 15


def pytest_addoption(parser: pytest.Parser) -> None:
    group = parser.getgroup("snugboard-proof")
    group.addoption("--ha-version", default=None, help="Home Assistant image tag: 2026.11.0, 2026.12.3 or beta")
    group.addoption("--container-lock", default=DEFAULT_LOCK, help="lock directory shared with other container users")
    group.addoption("--scratch", default=DEFAULT_SCRATCH, help="scratch folder for disposable config")
    group.addoption("--lock-timeout", default=3600, type=int, help="seconds to wait for the container lock")


def _snugboard_containers() -> list[str]:
    """Names of all containers whose name starts with snugboard-01-, running or not."""
    out = subprocess.run(
        ["podman", "ps", "-a", "--format", "{{.Names}}"],
        capture_output=True, text=True, check=False,
    ).stdout
    return [name for name in out.split() if name.startswith(h.CONTAINER_PREFIX)]


def acquire_container_lock(lock: Path, timeout: float) -> None:
    """Take the lock directory when no snugboard-01-* container exists. Waits and retries."""
    deadline = time.monotonic() + timeout
    while True:
        try:
            lock.mkdir()
        except FileExistsError:
            pass
        else:
            running = _snugboard_containers()
            if not running:
                return
            lock.rmdir()  # another container is up: give the lock back and wait
        if time.monotonic() > deadline:
            raise TimeoutError(f"container lock {lock} not free within {timeout} s")
        time.sleep(LOCK_POLL_SECONDS)


@dataclass
class Proof:
    version: str
    inst: h.HaInstance
    owner: h.Session
    owner_ws: h.WsClient
    owner_id: str
    guest_id: str
    guest: h.Session
    entry_id: str


@pytest.fixture(scope="session")
def ha(request: pytest.FixtureRequest):
    version = request.config.getoption("--ha-version")
    if not version:
        pytest.fail("--ha-version is required, for example --ha-version 2026.11.0")
    lock = Path(request.config.getoption("--container-lock"))
    scratch = Path(request.config.getoption("--scratch"))
    scratch.mkdir(parents=True, exist_ok=True)

    acquire_container_lock(lock, request.config.getoption("--lock-timeout"))
    name = h.CONTAINER_PREFIX + version.replace(".", "-")
    owner_ws: h.WsClient | None = None
    inst: h.HaInstance | None = None
    try:
        inst = h.start_ha(version, scratch)
        owner = h.onboard(inst)
        owner_ws = inst.ws(owner.access_token)
        entry_id = inst.add_integration(owner.access_token, DOMAIN)
        # Entry setup runs in the background after the flow returns.
        h.wait_for(
            lambda: send(owner_ws, {"type": SETTINGS_PREFIX + "get"}).get("success"),
            timeout=120, interval=1, what="settings commands registered",
        )
        owner_id = send(owner_ws, {"type": "auth/current_user"})["result"]["id"]
        guest_id = h.create_non_admin_user(owner_ws)
        guest = h.login(inst, h.GUEST_USERNAME, h.GUEST_PASSWORD)
        yield Proof(
            version=version, inst=inst, owner=owner, owner_ws=owner_ws,
            owner_id=owner_id, guest_id=guest_id, guest=guest, entry_id=entry_id,
        )
    finally:
        if owner_ws is not None:
            owner_ws.close()
        if inst is not None:
            inst.stop()
        # Also remove by name if start_ha failed before returning an instance.
        subprocess.run(["podman", "rm", "-f", "--volumes", name], capture_output=True, check=False)
        leftover = [n for n in _snugboard_containers() if n == name]
        print(f"\ncontainer {name} removed: {not leftover}")
        try:
            lock.rmdir()
            print(f"container lock released: {lock}")
        except OSError as err:
            print(f"container lock not released: {err}")


def send(ws: h.WsClient, payload: dict) -> dict:
    """Send one command and return its full result message (success, result or error)."""
    ws._next_id += 1
    msg_id = ws._next_id
    ws._send_json({"id": msg_id, **payload})
    while True:
        message = ws._recv_json()
        if message.get("type") == "result" and message.get("id") == msg_id:
            return message
