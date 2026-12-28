"""A call without a user never writes the house layer (decision 0009, option 1).

The container configuration holds an automation that runs without a user every
10 seconds and tries to write the house layer. This replaces the 130 second proof
of 0.1.4 (an automation that fires every minute) with a 10 second one.
"""

from __future__ import annotations

import time
from typing import Any

import ha_harness as h

ADMIN_HOUSE = {"theme": "grey"}


def test_automation_without_a_user_cannot_write_the_house_layer(ha: Any) -> None:
    saved = ha.owner_ws.send({"type": "snugboard/settings/save_house", "settings": ADMIN_HOUSE})
    assert saved["success"], saved

    def refused_in_log() -> bool:
        return "A call without a user" in ha.inst.logs()

    h.wait_for(refused_in_log, timeout=90, interval=3, what="a refusal of the automation")
    # Let at least one more run pass, then check that nothing changed.
    time.sleep(12)
    layers = ha.owner_ws.send({"type": "snugboard/settings/get"})["result"]
    assert layers["house"] == ADMIN_HOUSE
    states = ha.inst.rest("GET", "/api/states", token=ha.owner.access_token)
    automation = next(s for s in states if s["entity_id"].startswith("automation.snugboard_test"))
    assert automation["attributes"].get("last_triggered")
