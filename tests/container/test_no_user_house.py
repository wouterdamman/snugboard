"""A call without a user never writes the house layer (decision 0009, option 1).

The container configuration holds an automation that runs without a user every
10 seconds and tries to write the house layer. This replaces the 130 second proof
of 0.1.4 (an automation that fires every minute) with a 10 second one.

The house layer is checked first, after the automation has run at least twice. The
refusal text in the log is checked last, so a changed text cannot hide the real result.
"""

from __future__ import annotations

import time
from typing import Any

import ha_harness as h
import pytest

ADMIN_HOUSE = {"theme": "grey"}


def _last_triggered(ha: Any) -> str | None:
    states = ha.inst.rest("GET", "/api/states", token=ha.owner.access_token)
    for state in states:
        if state["entity_id"].startswith("automation.snugboard_test"):
            return state["attributes"].get("last_triggered")
    return None


def test_automation_without_a_user_cannot_write_the_house_layer(ha: Any) -> None:
    saved = h.save_settings(ha.owner_ws, "house", ADMIN_HOUSE)
    assert saved["success"], saved

    # Wait until the automation has run at least twice: last_triggered must change twice.
    seen: list[str] = []

    def ran_twice() -> bool:
        value = _last_triggered(ha)
        if value and (not seen or seen[-1] != value):
            seen.append(value)
        return len(seen) >= 2

    h.wait_for(ran_twice, timeout=90, interval=2, what="two runs of the automation")
    time.sleep(1)

    layers = ha.owner_ws.send({"type": "snugboard/settings/get"})["result"]
    assert layers["house"] == ADMIN_HOUSE
    assert "A call without a user" in ha.inst.logs()


def _house(ha: Any) -> Any:
    return ha.owner_ws.send({"type": "snugboard/settings/get"})["result"]["house"]


def test_a_script_has_the_access_of_the_person_who_starts_it(ha: Any) -> None:
    """F1: Home Assistant passes the user on, so a script opens no other way in."""
    assert h.save_settings(ha.owner_ws, "house", ADMIN_HOUSE)["success"]
    start = "/api/services/script/snugboard_test_save_house"
    with pytest.raises(h.HttpError) as error:
        ha.inst.rest("POST", start, body={}, token=ha.guest.access_token)
    assert error.value.status == 400
    assert "administrator" in error.value.body
    assert _house(ha) == ADMIN_HOUSE
    ha.inst.rest("POST", start, body={}, token=ha.owner.access_token)
    assert _house(ha) == {"theme": "white"}
