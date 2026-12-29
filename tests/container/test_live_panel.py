"""The panel in a real browser against a real Home Assistant (contract 1.2, sections 4 and 5).

Until this test, the source of the panel was proved against a fake `hass` that quotes the pinned
sources of Home Assistant's frontend. Here the real frontend of the container loads the real
bundle, and the panel's own source reads the real `hass`. Everything is invented: the entities
come from LIVE_PANEL_CONFIGURATION in conftest.py.

Who does what: this file owns the container and every assertion about Home Assistant (changes
from outside the browser, what arrived, what must not have arrived). The browser is driven by
tests/container/live_panel_driver.mjs through live_panel_client.py. Nothing in the product code
is a test hook: the driver reads the private `source` field of the panel element.

ORDER. The tests of this file share one browser page and run in the order they are written, from
top to bottom. The restart is the one before the last, and the last one reads the log of the whole
page. The restart leaves the shared container as the other test files expect it (Ha.restart in
conftest.py gives them a new owner connection).
"""

from __future__ import annotations

import os
import warnings
from collections.abc import Iterator
from typing import Any
from urllib.parse import urlsplit

import ha_harness as h
import live_panel_client as lp
import pytest

FLAG = "input_boolean.live_outside"  # changed from outside, and the history that is read
CALLED = "input_boolean.live_call"  # changed through the panel
RESTART_FLAG = "input_boolean.live_restart"  # "off" after every start (initial: false)
LOCK = "lock.live_lock"
LOCK_BACKING = "input_boolean.live_lock_backing"
GROUP = "group.live_group"
GROUP_MEMBERS = ["input_boolean.live_group_a", "input_boolean.live_group_b"]
SHOWN = [FLAG, CALLED, RESTART_FLAG, LOCK, LOCK_BACKING, GROUP, *GROUP_MEMBERS]


@pytest.fixture(scope="session")
def browser_ready() -> None:
    """Skips here when the browser is missing, but fails when CI says it must be there."""
    reason = os.environ.get(lp.SKIP_ENV)
    if reason:
        pytest.skip(reason)
    problem = lp.browser_problem()
    if problem is None:
        return
    if os.environ.get(lp.REQUIRE_ENV) == "1":
        pytest.fail(
            f"{lp.REQUIRE_ENV}=1, so the browser must be there, but: {problem}", pytrace=False
        )
    pytest.skip(f"no browser for the live panel test: {problem}")


@pytest.fixture(scope="module")
def panel(browser_ready: None, ha: Any) -> Iterator[lp.PanelDriver]:
    # A login of its own for the browser, so that nothing else shares or revokes its tokens.
    session = h.login(ha.inst, h.OWNER_USERNAME, h.OWNER_PASSWORD)
    assert session.refresh_token, "the login gave no refresh token"
    driver = lp.PanelDriver.start()
    try:
        driver.open(
            ha.inst.base_url,
            session.access_token,
            session.refresh_token,
            session.expires_in or 1800,
        )
        yield driver
    finally:
        driver.close()


def set_from_outside(ha: Any, entity_id: str, on: bool) -> None:
    """A change made in Home Assistant by this process, not by the browser."""
    ha.owner_ws.call(
        "call_service",
        domain="input_boolean",
        service="turn_on" if on else "turn_off",
        service_data={},
        target={"entity_id": entity_id},
    )


def state_in_ha(ha: Any, entity_id: str) -> str:
    state = ha.inst.rest("GET", f"/api/states/{entity_id}", token=ha.owner.access_token)
    return str(state["state"])


def wait_ha_state(ha: Any, entity_id: str, expected: str, timeout: float = 30) -> None:
    seen: list[str] = []

    def reached() -> bool:
        try:
            seen.append(state_in_ha(ha, entity_id))
        except h.HttpError as err:
            seen.append(f"HTTP {err.status}")
        return seen[-1] == expected

    try:
        h.wait_for(reached, timeout=timeout, interval=0.5, what=f"{entity_id} = {expected}")
    except h.HarnessError as err:
        raise AssertionError(
            f"Home Assistant should have {entity_id} = {expected!r} within {timeout} s, "
            f"last seen {seen[-1:]!r}"
        ) from err


# Point 1 ------------------------------------------------------------------------------------------


def test_the_panel_reaches_live_with_the_invented_entities(panel: lp.PanelDriver) -> None:
    panel.wait_freshness("live", timeout=90)
    panel.wait_state(FLAG, "off", timeout=30)
    home = panel.snapshot(SHOWN)
    assert home["freshness"] == "live"
    assert home["connection"] == "connected"
    assert home["staleSince"] is None
    assert home["entityCount"] >= len(SHOWN)
    missing = [entity for entity, found in home["entities"].items() if found is None]
    assert not missing, f"the source does not show these entities of the container: {missing}"
    assert home["entities"][LOCK]["domain"] == "lock"


# Point 2 ------------------------------------------------------------------------------------------


def test_the_panel_follows_a_change_made_outside_the_browser(
    ha: Any, panel: lp.PanelDriver
) -> None:
    panel.wait_freshness("live", timeout=30)
    set_from_outside(ha, FLAG, on=True)
    wait_ha_state(ha, FLAG, "on")
    panel.wait_state(FLAG, "on", timeout=20)
    set_from_outside(ha, FLAG, on=False)
    panel.wait_state(FLAG, "off", timeout=20)
    set_from_outside(ha, FLAG, on=True)  # history needs two states
    panel.wait_state(FLAG, "on", timeout=20)


# Point 4 ------------------------------------------------------------------------------------------


def test_a_harmless_call_through_the_panel_arrives_in_home_assistant(
    ha: Any, panel: lp.PanelDriver
) -> None:
    panel.wait_freshness("live", timeout=30)
    set_from_outside(ha, CALLED, on=False)
    wait_ha_state(ha, CALLED, "off")
    panel.wait_state(CALLED, "off", timeout=20)
    answer = panel.call(CALLED, "turn_on")
    assert answer == {"done": True}, f"the panel's own call failed: {answer}"
    wait_ha_state(ha, CALLED, "on")


def test_a_lock_call_without_a_confirmation_is_refused_and_sends_nothing(
    ha: Any, panel: lp.PanelDriver
) -> None:
    panel.wait_freshness("live", timeout=30)
    before = {entity: state_in_ha(ha, entity) for entity in (LOCK, LOCK_BACKING)}
    # Every service call in Home Assistant is an event. A second connection listens to them.
    watcher = ha.inst.ws(ha.owner.access_token)
    try:
        watcher.call("subscribe_events", event_type="call_service")
        refused = panel.call(LOCK, "unlock")
        assert refused["done"] is False
        assert refused["code"] == "deliberate_required", (
            f"expected the refusal deliberate_required, got {refused}. "
            "unknown_entity would mean that the template lock did not load."
        )
        # A call that was sent would reach Home Assistant before this one (same connection, same
        # order). So when this one has been seen, the lock call is known not to have been sent.
        control = panel.call(CALLED, "turn_off")
        assert control == {"done": True}, f"the control call failed: {control}"

        def control_seen() -> bool:
            watcher.drain(0.5)
            return any(
                event["event"]["data"].get("domain") == "input_boolean"
                and event["event"]["data"].get("service") == "turn_off"
                for event in watcher.events
            )

        h.wait_for(
            control_seen, timeout=20, interval=0.1, what="the control call in Home Assistant"
        )
        lock_calls = [
            event["event"]["data"]
            for event in watcher.events
            if event["event"]["data"].get("domain") == "lock"
        ]
        assert lock_calls == [], f"a call for the lock reached Home Assistant: {lock_calls}"
    finally:
        watcher.close()
    after = {entity: state_in_ha(ha, entity) for entity in (LOCK, LOCK_BACKING)}
    assert after == before, f"the lock or what it follows changed: {before} -> {after}"


# Point 5 ------------------------------------------------------------------------------------------


def test_a_group_has_the_members_the_source_expects(panel: lp.PanelDriver) -> None:
    panel.wait_freshness("live", timeout=30)
    home = panel.snapshot([GROUP, *GROUP_MEMBERS])
    group = home["entities"][GROUP]
    assert group is not None, f"{GROUP} is not in the panel's snapshot"
    members = group["attributes"].get("entity_id")
    assert isinstance(members, list), f"the source gives the members as {type(members).__name__}"
    assert sorted(members) == sorted(GROUP_MEMBERS)
    assert all(home["entities"][member] is not None for member in GROUP_MEMBERS)


def test_the_source_knows_the_time_and_the_zone_of_home_assistant(panel: lp.PanelDriver) -> None:
    """The time comes from the Date header of an answer of Home Assistant (contract 1.2)."""
    panel.wait_freshness("live", timeout=30)
    seen: list[dict[str, Any]] = []

    def knows() -> bool:
        seen.append(panel.snapshot([]))
        return seen[-1]["serverNow"] is not None

    h.wait_for(knows, timeout=30, interval=1, what="the time of Home Assistant in the source")
    home = seen[-1]
    # The browser and the container run on one machine, so the two clocks agree. The header has
    # whole seconds.
    assert abs(home["serverNow"] - home["browserNow"]) < 3000, home
    assert home["timeZone"] == "UTC"


def test_history_gives_real_rows(ha: Any, panel: lp.PanelDriver) -> None:
    panel.wait_freshness("live", timeout=30)
    seen: list[Any] = []

    def has_both_states() -> bool:
        answer = panel.history(FLAG)
        seen.append(answer)
        if not answer["done"]:
            return False
        values = {span["value"] for span in answer["result"]["spans"]}
        return {"on", "off"} <= values

    try:
        # The recorder commits every second; the rows of test 2 are there soon.
        h.wait_for(has_both_states, timeout=60, interval=1, what="history rows for both states")
    except h.HarnessError as err:
        raise AssertionError(f"the history never had the on and off of {FLAG}: {seen[-1]}") from err
    spans = seen[-1]["result"]["spans"]
    assert all(span["from"] < span["to"] for span in spans)
    assert [span["from"] for span in spans] == sorted(span["from"] for span in spans)


# Point 3 ------------------------------------------------------------------------------------------


def test_the_panel_turns_stale_when_home_assistant_restarts_and_recovers_by_itself(
    ha: Any, panel: lp.PanelDriver
) -> None:
    panel.wait_freshness("live", timeout=30)
    # The state before the restart is "on". After it, the container starts it as "off".
    set_from_outside(ha, RESTART_FLAG, on=True)
    panel.wait_state(RESTART_FLAG, "on", timeout=20)
    before = panel.report()
    assert before["markerFound"] is True
    assert before["loads"] == 1
    # Strict until here. Only the restart may cost Home Assistant's frontend a file (last test).
    assert before["pageErrors"] == [], f"page errors before the restart: {before['pageErrors']}"

    ha.restart()
    wait_ha_state(ha, RESTART_FLAG, "off", timeout=180)

    # Back to live by itself: this process never reloads the page or touches the panel.
    panel.wait_freshness("live", timeout=120)
    panel.wait_state(RESTART_FLAG, "off", timeout=60)
    after = panel.snapshot([RESTART_FLAG])
    assert after["freshness"] == "live"
    assert after["entities"][RESTART_FLAG]["state"] == "off", (
        "the panel says live but still shows the state from before the restart"
    )

    report = panel.report()
    sequence = [entry["value"] for entry in report["freshnessLog"]]
    assert "stale" in sequence, (
        f"the panel never said stale while Home Assistant restarted: {sequence}"
    )
    assert sequence[-1] == "live"
    assert report["markerFound"] is True, "the marker on window is gone: the page was reloaded"
    assert report["marker"] == before["marker"]
    assert report["loads"] == 1, f"the page loaded {report['loads']} times"
    # Home Assistant may replace the panel element here, for any custom panel: when the browser is
    # back before this integration has registered its panel, partial-panel-resolver.ts
    # (_updateRoutes, the same in 2026.11.0 and 2026.12.3) removes the element and makes a new one
    # when the panel is there. It depends on timing. Everything above holds for the element that is
    # on the page now, so what matters is proved: no reload, stale in between, live and fresh after.
    if report["replaced"]:
        warnings.warn(
            f"Home Assistant replaced the panel element {report['replaced']} time(s) in a restart",
            stacklevel=1,
        )


# Last ---------------------------------------------------------------------------------------


def test_the_browser_stayed_clean_during_the_whole_run(ha: Any, panel: lp.PanelDriver) -> None:
    report = panel.report()
    # The restart test proved that there were none before the restart.
    lost = [
        error
        for error in report["pageErrors"]
        if lp.is_frontend_chunk_lost_in_restart(error, ha.inst.base_url)
    ]
    errors = [error for error in report["pageErrors"] if error not in lost]
    assert errors == [], f"page errors: {errors}"
    if lost:
        warnings.warn(
            f"Home Assistant's own frontend could not load {len(lost)} of its files while the "
            f"server restarted: {lost[0]['message']}",
            stacklevel=1,
        )
    ours = [error for error in report["consoleErrors"] if error["ours"]]
    assert ours == [], f"console errors from our bundle: {ours}"
    assert report["outsideFromBundle"] == [], (
        f"the Snugboard bundle asked for outside addresses: {report['outsideFromBundle']}"
    )
    # What Home Assistant's own frontend asked for was blocked. It is told, not judged.
    hosts = sorted({urlsplit(item["url"]).netloc for item in report["outside"]})
    if hosts:
        warnings.warn(
            f"Home Assistant's own frontend made {len(report['outside'])} outside request(s), "
            f"blocked by the test: {hosts}",
            stacklevel=1,
        )
    others = [error for error in report["consoleErrors"] if not error["ours"]]
    if others:
        warnings.warn(
            f"{len(others)} console error(s) from Home Assistant's own frontend or the browser "
            f"(for example the lost connection during the restart); the first: {others[0]['text']}",
            stacklevel=1,
        )
