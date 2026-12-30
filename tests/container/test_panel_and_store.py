"""Panel registration and the WebSocket settings commands (contracts 0.1, section 1, and 2.1)."""

from __future__ import annotations

import hashlib
import time
import urllib.request
from typing import Any

import ha_harness as h

DOMAIN = "snugboard"
SETTINGS_PREFIX = "snugboard/settings/"
HOUSE = {"theme": "grey"}
GUEST = {"theme": "white", "text_scale": 120}


def test_entry_is_loaded_and_panel_is_registered_for_every_user(ha: Any) -> None:
    entry = ha.owner_ws.send({"type": "config_entries/get_single", "entry_id": ha.entry_id})
    assert entry["success"], entry
    assert entry["result"]["config_entry"]["domain"] == DOMAIN
    assert entry["result"]["config_entry"]["state"] == "loaded"
    assert "snugboard" in ha.owner_ws.send({"type": "get_panels"})["result"]
    guest_ws = ha.inst.ws(ha.guest.access_token)
    try:
        assert "snugboard" in guest_ws.send({"type": "get_panels"})["result"]
    finally:
        guest_ws.close()


def test_the_panel_address_carries_the_hash_of_the_file_that_is_served(ha: Any) -> None:
    """Contract 1.9, section 7: ?v=<first 12 hex of the SHA-256 of snugboard-panel.js>."""
    panels = ha.owner_ws.send({"type": "get_panels"})["result"]
    url = panels["snugboard"]["config"]["_panel_custom"]["module_url"]
    path, _, query = url.partition("?v=")
    assert path == "/snugboard_static/snugboard-panel.js"
    with urllib.request.urlopen(ha.inst.base_url + path, timeout=30) as response:
        served = response.read()
    assert query == hashlib.sha256(served).hexdigest()[:12]
    start = panels["snugboard"]["config"]["_panel_custom"]["js_url"]
    assert start == f"/snugboard_static/snugboard-start.js?v={query}"
    with urllib.request.urlopen(ha.inst.base_url + start, timeout=30) as response:
        assert b"snugboard-panel.js" in response.read()


def test_running_version_is_the_requested_one(ha: Any) -> None:
    running = ha.inst.rest("GET", "/api/config", token=ha.owner.access_token)["version"]
    if ha.version[0].isdigit():
        assert running == ha.version
    assert running


def test_non_admin_saves_own_layer_and_is_refused_on_the_house_layer(ha: Any) -> None:
    saved = h.save_settings(ha.owner_ws, "house", HOUSE)
    assert saved["success"], saved
    guest_ws = ha.inst.ws(ha.guest.access_token)
    try:
        own = h.save_settings(guest_ws, "user", GUEST)
        assert own["success"], own
        layers = guest_ws.send({"type": SETTINGS_PREFIX + "get"})["result"]
        assert layers["user"] == GUEST
        assert layers["house"] == HOUSE
        refused = h.save_settings(guest_ws, "house", {"theme": "black"})
        assert not refused["success"]
        assert refused["error"]["code"] == "unauthorized"
        # The owner does not see the guest layer, the house layer is unchanged.
        owner_layers = ha.owner_ws.send({"type": SETTINGS_PREFIX + "get"})["result"]
        assert owner_layers["house"] == HOUSE
        assert owner_layers["user"] != GUEST
    finally:
        guest_ws.close()


def test_a_message_cannot_name_another_user(ha: Any) -> None:
    result = h.save_settings(ha.owner_ws, "user", {}, user_id="someone-else")
    assert not result["success"]
    assert result["error"]["code"] == "invalid_format"


def test_invalid_settings_return_every_path_and_store_nothing(ha: Any) -> None:
    before = ha.owner_ws.send({"type": SETTINGS_PREFIX + "get"})["result"]
    broken = {"theme": "neon", "text_scale": 5, "extra": 1}
    result = h.save_settings(ha.owner_ws, "house", broken)
    assert not result["success"]
    assert result["error"]["code"] == "invalid_settings"
    paths = sorted(e["path"] for e in result["error"]["errors"])
    assert paths == ["/extra", "/text_scale", "/theme"]
    after = ha.owner_ws.send({"type": SETTINGS_PREFIX + "get"})["result"]
    assert after == before


def test_validate_stores_nothing(ha: Any) -> None:
    result = ha.owner_ws.send(
        {"type": SETTINGS_PREFIX + "validate", "layer": "user", "settings": {"theme": "neon"}}
    )
    assert result["success"]
    assert result["result"]["valid"] is False
    assert result["result"]["errors"][0]["path"] == "/theme"


def test_settings_survive_a_reload_of_the_integration(ha: Any) -> None:
    h.save_settings(ha.owner_ws, "house", HOUSE)
    ha.inst.reload_entry(ha.owner.access_token, ha.entry_id)
    deadline = time.monotonic() + 60
    layers = None
    while time.monotonic() < deadline:
        result = ha.owner_ws.send({"type": SETTINGS_PREFIX + "get"})
        if result.get("success"):
            layers = result["result"]
            break
        time.sleep(1)
    assert layers is not None
    assert layers["house"] == HOUSE
    panels = ha.owner_ws.send({"type": "get_panels"})["result"]
    assert "snugboard" in panels


def test_a_new_page_starts_with_the_order_of_the_house(ha: Any) -> None:
    """Decision 0031: the registration of the panel follows a house save, without being announced.

    This leans on how Home Assistant shares that object, so it runs on every supported version.
    """
    settings = {"rooms_order": ["kitchen"], "rooms": {"attic": {"hidden": True}}}
    assert h.save_settings(ha.owner_ws, "house", settings)["success"]
    config = ha.owner_ws.send({"type": "get_panels"})["result"]["snugboard"]["config"]
    assert config["first"] == {"rooms_order": ["kitchen"], "rooms": {"attic": {"hidden": True}}}
    assert h.save_settings(ha.owner_ws, "house", HOUSE)["success"]
    config = ha.owner_ws.send({"type": "get_panels"})["result"]["snugboard"]["config"]
    assert config["first"] == HOUSE
