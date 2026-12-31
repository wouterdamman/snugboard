"""The browser driver of the live panel test (tests/container/live_panel_driver.mjs).

No Home Assistant and no container. A fake page on 127.0.0.1 stands in for the panel (see
tests/unit/fake_panel/). These tests prove that the driver keeps its promises, so that a green
live test means something: the protocol, the limits and their messages, that a missing step or a
reload fails, that a token never comes back out, and that an outside request is told apart by who
made it.

They need Node and Playwright's Chromium. Without them they skip, except when
SNUGBOARD_REQUIRE_BROWSER=1 (the container jobs of CI), where they fail.
"""

from __future__ import annotations

import importlib.util
import json
import os
import sys
import threading
import time
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import pytest

_PATH = Path(__file__).resolve().parents[1] / "container" / "live_panel_client.py"
_SPEC = importlib.util.spec_from_file_location("snugboard_live_panel_client", _PATH)
assert _SPEC is not None
assert _SPEC.loader is not None
lp: Any = importlib.util.module_from_spec(_SPEC)
sys.modules["snugboard_live_panel_client"] = lp
_SPEC.loader.exec_module(lp)

FAKE = Path(__file__).with_name("fake_panel")
ACCESS = "access-token-invented-0123456789"
REFRESH = "refresh-token-invented-9876543210"


class FakeState:
    """What the fake page reads, and what it reported back."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.freshness = "loading"
        self.entities: dict[str, str] = {}
        self.actions: list[dict[str, Any]] = []
        self.calls: list[dict[str, Any]] = []
        self.tokens: Any = None
        self.page_loads = 0

    def act(self, kind: str) -> None:
        with self.lock:
            self.actions.append({"n": len(self.actions) + 1, "kind": kind})


class Handler(BaseHTTPRequestHandler):
    state: FakeState

    def log_message(self, format: str, *args: Any) -> None:
        pass

    def _send(self, body: bytes, content_type: str) -> None:
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        state = self.state
        if self.path == "/snugboard":
            with state.lock:
                state.page_loads += 1
                state.actions = []  # a new page load starts with no commands pending
            self._send((FAKE / "page.html").read_bytes(), "text/html")
        elif self.path == "/snugboard_static/fake-panel.js":
            self._send((FAKE / "fake-panel.js").read_bytes(), "text/javascript")
        elif self.path == "/fake/state":
            with state.lock:
                body = {
                    "freshness": state.freshness,
                    "entities": state.entities,
                    "actions": state.actions,
                }
            self._send(json.dumps(body).encode(), "application/json")
        else:
            self.send_error(404)

    def do_POST(self) -> None:
        raw = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        with self.state.lock:
            if self.path == "/fake/tokens":
                self.state.tokens = json.loads(raw)
            elif self.path == "/fake/call":
                self.state.calls.append(json.loads(raw))
        self._send(b"{}", "application/json")


@pytest.fixture
def fake() -> Iterator[tuple[FakeState, str]]:
    state = FakeState()
    handler = type("BoundHandler", (Handler,), {"state": state})
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        yield state, f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=10)


@pytest.fixture(scope="module", autouse=True)
def browser_available() -> None:
    problem = lp.browser_problem()
    if problem is None:
        return
    if os.environ.get(lp.REQUIRE_ENV) == "1":
        pytest.fail(f"{lp.REQUIRE_ENV}=1 but the browser is not available: {problem}")
    pytest.skip(problem)


@pytest.fixture
def driver() -> Iterator[Any]:
    drv = lp.PanelDriver.start()
    try:
        yield drv
    finally:
        drv.close()
        assert drv._process.poll() is not None, "the driver process is still running"


def open_page(drv: Any, base_url: str) -> None:
    drv.open(base_url, ACCESS, REFRESH, 1800, timeout=30)


def test_the_protocol_end_to_end(fake: tuple[FakeState, str], driver: Any) -> None:
    state, base_url = fake
    open_page(driver, base_url)
    # The tokens are stored the way Home Assistant's frontend reads them.
    deadline = time.monotonic() + 10
    while state.tokens is None and time.monotonic() < deadline:
        time.sleep(0.05)
    assert state.tokens["hassUrl"] == base_url
    assert state.tokens["clientId"] == base_url + "/"
    assert state.tokens["access_token"] == ACCESS
    assert state.tokens["refresh_token"] == REFRESH
    assert state.tokens["expires"] > time.time() * 1000

    state.freshness = "live"
    state.entities = {"input_boolean.one": "off", "lock.front": "locked"}
    driver.wait_freshness("live", timeout=10)
    driver.wait_state("input_boolean.one", "off", timeout=10)
    state.entities["input_boolean.one"] = "on"
    driver.wait_state("input_boolean.one", "on", timeout=10)
    snap = driver.snapshot(["input_boolean.one", "nothing.here"])
    assert snap["freshness"] == "live"
    assert snap["serverNow"] == 1_800_000_000_000
    assert snap["entities"]["input_boolean.one"]["state"] == "on"
    assert snap["entities"]["nothing.here"] is None

    assert driver.call("input_boolean.one", "turn_on") == {"done": True}
    assert state.calls == [{"entityId": "input_boolean.one", "service": "turn_on"}]
    refused = driver.call("lock.front", "unlock")
    assert refused["done"] is False
    assert refused["code"] == "deliberate_required"
    assert len(state.calls) == 1  # the refused call sent nothing

    rows = driver.history("input_boolean.one")
    assert rows["done"] is True
    assert [span["value"] for span in rows["result"]["spans"]] == ["off", "on"]

    report = driver.report()
    assert report["markerFound"] is True
    assert report["loads"] == 1
    assert [entry["value"] for entry in report["freshnessLog"]] == ["loading", "live"]
    assert report["pageErrors"] == []
    assert report["consoleErrors"] == []


def test_a_confirmed_call_carries_an_intent_like_the_card_makes_one(
    fake: tuple[FakeState, str], driver: Any
) -> None:
    state, base_url = fake
    open_page(driver, base_url)
    state.freshness = "live"
    state.entities = {"lock.front": "locked"}
    driver.wait_freshness("live", timeout=10)
    before = time.time() * 1000
    first = driver.call("lock.front", "unlock", {"code": "invented-code"}, confirm=True)
    second = driver.call("lock.front", "unlock", {"code": "invented-code"}, confirm=True)
    after = time.time() * 1000
    assert first == {"done": True}
    assert second == {"done": True}
    intents = [call["deliberate"] for call in state.calls]
    assert len(intents) == 2
    for intent in intents:
        assert intent["entityId"] == "lock.front"
        assert intent["service"] == "unlock"
        assert intent["data"] == {"code": "invented-code"}
        assert before - 5000 <= intent["confirmedAt"] <= after + 5000
    # One confirmation is good for one call: a source accepts an id once.
    assert intents[0]["id"] != intents[1]["id"]
    assert all(call["data"] == {"code": "invented-code"} for call in state.calls)
    # Without `confirm` the same call is refused and sends nothing.
    refused = driver.call("lock.front", "unlock", {"code": "invented-code"})
    assert refused["done"] is False
    assert refused["code"] == "deliberate_required"
    assert len(state.calls) == 2


def test_a_numeric_history_is_asked_with_its_shape_and_buckets(
    fake: tuple[FakeState, str], driver: Any
) -> None:
    state, base_url = fake
    open_page(driver, base_url)
    state.freshness = "live"
    driver.wait_freshness("live", timeout=10)
    answer = driver.history("sensor.invented", shape="numeric", buckets=12)
    assert answer["done"] is True
    assert answer["result"]["shape"] == "numeric"
    assert answer["result"]["unit"] == "\u00b0C"
    assert answer["result"]["buckets"][0]["count"] == 12


def test_a_wait_has_a_limit_and_says_what_it_expected_and_saw(
    fake: tuple[FakeState, str], driver: Any
) -> None:
    state, base_url = fake
    state.freshness = "live"
    open_page(driver, base_url)
    driver.wait_freshness("live", timeout=10)
    started = time.monotonic()
    with pytest.raises(lp.DriverError) as freshness:
        driver.wait_freshness("stale", timeout=1)
    assert time.monotonic() - started < 8
    assert 'expected data-freshness="stale" within 1000 ms' in str(freshness.value)
    assert 'it is "live"' in str(freshness.value)
    with pytest.raises(lp.DriverError) as entity:
        driver.wait_state("input_boolean.one", "on", timeout=1)
    assert 'expected input_boolean.one to be "on" within 1000 ms' in str(entity.value)
    assert "freshness live" in str(entity.value)


def test_a_missing_step_fails(driver: Any) -> None:
    with pytest.raises(lp.DriverError, match="open the page first"):
        driver.wait_freshness("live", timeout=1)
    with pytest.raises(lp.DriverError, match="unknown command"):
        driver.request("nonsense")
    with pytest.raises(lp.DriverError, match=r"baseUrl must be an http address on 127\.0\.0\.1"):
        driver.open("http://example.com", ACCESS, REFRESH, 1800, timeout=5)


def test_a_panel_that_never_appears_fails_with_the_address(driver: Any) -> None:
    # Nothing listens on this port: the page cannot load, so no panel appears.
    with pytest.raises(lp.DriverError):
        driver.open("http://127.0.0.1:9", ACCESS, REFRESH, 1800, timeout=3)


def test_a_reload_is_noticed(fake: tuple[FakeState, str], driver: Any) -> None:
    state, base_url = fake
    state.freshness = "live"
    open_page(driver, base_url)
    driver.wait_freshness("live", timeout=10)
    state.act("reload")
    deadline = time.monotonic() + 10
    while state.page_loads < 2 and time.monotonic() < deadline:
        time.sleep(0.05)
    assert state.page_loads == 2
    # The new page loads asynchronously: ask until the answer is the reload message.
    message = ""
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline and "reloaded or navigated" not in message:
        try:
            driver.snapshot([])
        except lp.DriverError as err:
            message = str(err)
        time.sleep(0.05)
    assert "reloaded or navigated" in message
    report = driver.report()
    assert report["markerFound"] is False
    assert report["loads"] == 2


def test_a_wait_follows_a_panel_that_is_replaced_without_a_reload(
    fake: tuple[FakeState, str], driver: Any
) -> None:
    state, base_url = fake
    state.freshness = "stale"
    open_page(driver, base_url)
    driver.wait_freshness("stale", timeout=10)

    def replace_then_live() -> None:
        state.act("replace")
        time.sleep(1.5)
        state.freshness = "live"

    later = threading.Timer(0.5, replace_then_live)
    later.start()
    try:
        driver.wait_freshness("live", timeout=10)  # this wait began on the old element
    finally:
        later.join()
    assert driver.snapshot([])["freshness"] == "live"
    report = driver.report()
    assert report["replaced"] == 1
    assert report["markerFound"] is True
    assert report["loads"] == 1


@pytest.mark.parametrize("read", ["snapshot", "wait_state"])
def test_a_read_follows_a_panel_that_is_replaced_at_that_moment(
    fake: tuple[FakeState, str], driver: Any, read: str
) -> None:
    state, base_url = fake
    state.freshness = "live"
    state.entities = {"switch.a": "on"}
    open_page(driver, base_url)
    driver.wait_freshness("live", timeout=10)
    state.act("unplug")
    time.sleep(0.5)
    later = threading.Timer(0.5, lambda: state.act("replace"))
    later.start()
    try:
        if read == "snapshot":
            assert driver.snapshot([])["connection"] == "connected"
        else:
            driver.wait_state("switch.a", "on", timeout=10)
    finally:
        later.join()
    report = driver.report()
    assert (report["replaced"], report["loads"]) == (1, 1)


def test_a_panel_that_stays_without_a_source_fails(
    fake: tuple[FakeState, str], driver: Any
) -> None:
    state, base_url = fake
    state.freshness = "live"
    open_page(driver, base_url)
    driver.wait_freshness("live", timeout=10)
    state.act("unplug")
    time.sleep(0.5)
    with pytest.raises(lp.DriverError, match="the panel has no source"):
        driver.request("snapshot", timeout=1, entityIds=[])


def test_a_token_never_comes_back_out(fake: tuple[FakeState, str], driver: Any) -> None:
    state, base_url = fake
    state.freshness = "live"
    open_page(driver, base_url)
    driver.wait_freshness("live", timeout=10)
    state.act("bundleConsoleError")
    deadline = time.monotonic() + 10
    report: dict[str, Any] = {}
    while time.monotonic() < deadline:
        report = driver.report()
        if report["consoleErrors"]:
            break
        time.sleep(0.05)
    assert report["consoleErrors"], "the fake page's console error did not arrive"
    text = json.dumps(report)
    assert ACCESS not in text
    assert REFRESH not in text
    assert "leak ***" in text
    assert report["consoleErrors"][0]["ours"] is True


def test_an_error_of_the_bundle_is_told_apart_from_one_of_the_page(
    fake: tuple[FakeState, str], driver: Any
) -> None:
    state, base_url = fake
    state.freshness = "live"
    open_page(driver, base_url)
    driver.wait_freshness("live", timeout=10)
    state.act("bundlePageError")
    state.act("otherConsoleError")
    deadline = time.monotonic() + 10
    report: dict[str, Any] = {}
    while time.monotonic() < deadline:
        report = driver.report()
        if report["pageErrors"] and report["consoleErrors"]:
            break
        time.sleep(0.05)
    assert [error["ours"] for error in report["pageErrors"]] == [True]
    assert [error["ours"] for error in report["consoleErrors"]] == [False]


def test_an_outside_request_is_blocked_and_told_apart_by_who_made_it(
    fake: tuple[FakeState, str], driver: Any
) -> None:
    state, base_url = fake
    state.freshness = "live"
    open_page(driver, base_url)
    driver.wait_freshness("live", timeout=10)
    state.act("otherOutside")
    deadline = time.monotonic() + 10
    report: dict[str, Any] = {}
    while time.monotonic() < deadline:
        report = driver.report()
        if report["outside"]:
            break
        time.sleep(0.05)
    assert [item["url"] for item in report["outside"]] == ["http://203.0.113.10/other"]
    assert report["outsideFromBundle"] == []  # not from the bundle: an inline script of the page
    state.act("bundleOutside")
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        report = driver.report()
        if report["outsideFromBundle"]:
            break
        time.sleep(0.05)
    assert [item["url"] for item in report["outsideFromBundle"]] == ["http://203.0.113.9/ours"]
    assert len(report["outside"]) == 2


def test_a_dead_driver_is_reported_not_waited_for(fake: tuple[FakeState, str], driver: Any) -> None:
    _, base_url = fake
    open_page(driver, base_url)
    driver.kill()
    with pytest.raises(lp.DriverError, match="not running"):
        driver.report()


def test_only_a_lost_file_of_home_assistants_own_frontend_is_excused() -> None:
    base = "http://127.0.0.1:8123"
    lost = "Failed to fetch dynamically imported module: "

    def excused(message: str, name: str = "TypeError", ours: bool = False) -> bool:
        error = {"name": name, "message": message, "ours": ours}
        result: bool = lp.is_frontend_chunk_lost_in_restart(error, base)
        return result

    assert excused(f"{lost}{base}/frontend_latest/58234.0628d550753cd777.js")
    assert not excused(f"{lost}{base}/frontend_latest/58234.js", ours=True)
    assert not excused(f"{lost}{base}/snugboard_static/panel.js")
    assert not excused(f"{lost}http://203.0.113.9/frontend_latest/1.js")
    assert not excused(f"{lost}{base}/frontend_latest/../snugboard_static/panel.js")
    assert not excused("x is undefined")
    assert not excused("the page crashed", name="crash")
