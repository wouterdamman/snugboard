"""The Python end of tests/container/live_panel_driver.mjs: a browser that pytest can talk to.

The driver is a Node program with the Playwright of package.json. This module starts it, sends it
one JSON line per request and reads one JSON line back. It has no tests of its own except
tests/unit/test_live_panel_driver.py, which runs it against a fake page.

Every request has a limit: the driver is told the limit for its own wait (so its message says what
was expected and seen), and this side gives up a little later and kills the driver.
"""

from __future__ import annotations

import collections
import contextlib
import json
import queue
import re
import shutil
import subprocess
import threading
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parents[2]
DRIVER = Path(__file__).with_name("live_panel_driver.mjs")

# CI sets this to "1": a missing browser must then fail the run, never skip it silently.
REQUIRE_ENV = "SNUGBOARD_REQUIRE_BROWSER"
# The package job sets this to the reason the live panel does not run there.
SKIP_ENV = "SNUGBOARD_SKIP_LIVE_PANEL"

# Extra seconds this side waits after the limit it gave the driver.
GRACE = 20.0


class DriverError(RuntimeError):
    """The browser driver failed, or did not answer within its limit."""


def browser_problem() -> str | None:
    """Why the browser cannot run on this machine, or None when it can."""
    node = shutil.which("node")
    if node is None:
        return "node is not installed"
    try:
        result = subprocess.run(
            [node, str(DRIVER), "--check"],
            cwd=REPO,
            capture_output=True,
            text=True,
            timeout=120,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return "launching Chromium did not finish within 120 seconds"
    if result.returncode != 0:
        detail = (result.stderr.strip() or result.stdout.strip())[-400:]
        return (
            "Playwright's Chromium cannot be launched (run `pnpm install` and "
            f"`pnpm exec playwright install chromium`): {detail}"
        )
    return None


def is_frontend_chunk_lost_in_restart(error: dict[str, Any], base_url: str) -> bool:
    """Home Assistant's own frontend could not load one of its own files.

    Its frontend loads parts on demand. When it asks for one while the server restarts, the browser
    reports a page error that says nothing about the panel. Only that exact error, for a file under
    /frontend_latest/ or /frontend_es5/ of this server, is recognised: a file of our bundle, an
    outside address, a crash and every other error are not.
    """
    pattern = (
        r"Failed to fetch dynamically imported module: "
        + re.escape(base_url.rstrip("/"))
        + r"/frontend_(latest|es5)/[\w.-]+\.js"
    )
    return (
        error.get("ours") is False
        and error.get("name") == "TypeError"
        and re.fullmatch(pattern, str(error.get("message"))) is not None
    )


class PanelDriver:
    """One running driver process, and with it one Chromium."""

    def __init__(self, process: subprocess.Popen[str]) -> None:
        self._process = process
        self._answers: queue.Queue[str | None] = queue.Queue()
        self._stderr: collections.deque[str] = collections.deque(maxlen=30)
        self._next_id = 0
        threading.Thread(target=self._read_stdout, daemon=True).start()
        threading.Thread(target=self._read_stderr, daemon=True).start()

    @classmethod
    def start(cls) -> PanelDriver:
        node = shutil.which("node")
        if node is None:
            raise DriverError("node is not installed")
        process = subprocess.Popen(
            [node, str(DRIVER)],
            cwd=REPO,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )
        return cls(process)

    # Reading ---------------------------------------------------------------------------

    def _read_stdout(self) -> None:
        stream = self._process.stdout
        if stream is not None:
            for line in stream:
                self._answers.put(line)
        self._answers.put(None)  # end of output: the driver is gone

    def _read_stderr(self) -> None:
        stream = self._process.stderr
        if stream is not None:
            for line in stream:
                self._stderr.append(line.rstrip())

    def _stderr_tail(self) -> str:
        return "\n".join(self._stderr)

    # Talking ---------------------------------------------------------------------------

    def request(self, cmd: str, timeout: float = 30.0, **args: Any) -> Any:
        """Send one command and return its result. `timeout` is in seconds."""
        if self._process.poll() is not None:
            raise DriverError(
                f"the browser driver is not running (exit {self._process.returncode}); "
                f"last stderr:\n{self._stderr_tail()}"
            )
        self._next_id += 1
        request_id = self._next_id
        message = {"id": request_id, "cmd": cmd, "timeoutMs": int(timeout * 1000), **args}
        stdin = self._process.stdin
        assert stdin is not None
        try:
            stdin.write(json.dumps(message) + "\n")
            stdin.flush()
        except OSError as err:
            raise DriverError(f"cannot send {cmd} to the browser driver: {err}") from err
        try:
            line = self._answers.get(timeout=timeout + GRACE)
        except queue.Empty:
            self.kill()
            raise DriverError(
                f"no answer to {cmd} within {timeout + GRACE:.0f} s (the driver was stopped); "
                f"last stderr:\n{self._stderr_tail()}"
            ) from None
        if line is None:
            raise DriverError(
                f"the browser driver ended while answering {cmd} "
                f"(exit {self._process.poll()}); last stderr:\n{self._stderr_tail()}"
            )
        try:
            answer = json.loads(line)
        except json.JSONDecodeError:
            self.kill()
            raise DriverError(f"the driver answered {cmd} with a line that is not JSON") from None
        if answer.get("id") != request_id:
            self.kill()
            raise DriverError(
                f"the driver answered request {answer.get('id')} while {request_id} ({cmd}) "
                "was waiting: the protocol is out of step"
            )
        if not answer.get("ok"):
            raise DriverError(f"{cmd}: {answer.get('error')}")
        return answer.get("result")

    # The commands ----------------------------------------------------------------------

    def open(
        self,
        base_url: str,
        access_token: str,
        refresh_token: str,
        expires_in: int,
        timeout: float = 90.0,
    ) -> None:
        self.request(
            "open",
            timeout=timeout,
            baseUrl=base_url,
            accessToken=access_token,
            refreshToken=refresh_token,
            expiresIn=expires_in,
        )

    def wait_freshness(self, value: str, timeout: float = 60.0) -> None:
        self.request("waitFreshness", timeout=timeout, value=value)

    def wait_state(self, entity_id: str, value: str, timeout: float = 20.0) -> None:
        self.request("waitState", timeout=timeout, entityId=entity_id, value=value)

    def snapshot(self, entity_ids: list[str]) -> dict[str, Any]:
        result: dict[str, Any] = self.request("snapshot", entityIds=entity_ids)
        return result

    def call(
        self,
        entity_id: str,
        service: str,
        data: dict[str, Any] | None = None,
        *,
        confirm: bool = False,
    ) -> dict[str, Any]:
        """Call the panel's own source. The answer says `done`, or the error `code`.

        With `confirm` the call carries a confirmation like the one a card makes after a person
        confirmed (see confirmLikeTheCard in live_panel_driver.mjs).
        """
        args: dict[str, Any] = {"entityId": entity_id, "service": service}
        if data is not None:
            args["data"] = data
        if confirm:
            args["confirm"] = True
        result: dict[str, Any] = self.request("call", timeout=30, **args)
        return result

    def history(
        self,
        entity_id: str,
        window_ms: int = 3_600_000,
        shape: str = "spans",
        buckets: int | None = None,
    ) -> dict[str, Any]:
        args: dict[str, Any] = {"entityId": entity_id, "windowMs": window_ms, "shape": shape}
        if buckets is not None:
            args["buckets"] = buckets
        result: dict[str, Any] = self.request("history", timeout=30, **args)
        return result

    def show_page(self, page: str) -> dict[str, Any]:
        """Open a page with its button in the navigation: `path`, `title`, `cards`, `failures`."""
        result: dict[str, Any] = self.request("showPage", timeout=40, page=page)
        return result

    def go_back(self, path: str) -> dict[str, Any]:
        result: dict[str, Any] = self.request("goBack", timeout=30, path=path)
        return result

    def tap_lock(self, entity_id: str, button: str, code: str) -> None:
        """Tap `button` on the card of a lock, type the code and confirm."""
        self.request("tapLock", timeout=60, entityId=entity_id, button=button, code=code)

    def report(self) -> dict[str, Any]:
        result: dict[str, Any] = self.request("report")
        return result

    # Ending ----------------------------------------------------------------------------

    def kill(self) -> None:
        if self._process.poll() is None:
            self._process.kill()
            self._process.wait(timeout=10)

    def close(self) -> None:
        """Close the browser and stop the driver. Safe to call twice."""
        if self._process.poll() is None:
            with contextlib.suppress(DriverError):
                self.request("close", timeout=20)
            with contextlib.suppress(subprocess.TimeoutExpired):
                self._process.wait(timeout=10)
        self.kill()
        if self._process.stdin is not None:
            with contextlib.suppress(OSError):
                self._process.stdin.close()
