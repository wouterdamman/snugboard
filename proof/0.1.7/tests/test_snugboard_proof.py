"""Part B: Snugboard on a disposable Home Assistant container, chosen with --ha-version.

Invented users and data only. Every test uses the session fixture `ha` from conftest.py.
"""

from __future__ import annotations

import subprocess

import ha_harness as h

from conftest import DOMAIN, SETTINGS_PREFIX, send

PANEL_URL_PATH = "snugboard"
HOUSE_LAYER = {"theme": "grey"}
GUEST_LAYER = {"theme": "white", "text_scale": 120}


def test_entry_loads_and_panel_is_registered(ha):
    entry = send(ha.owner_ws, {"type": "config_entries/get_single", "entry_id": ha.entry_id})
    assert entry["success"], entry
    assert entry["result"]["config_entry"]["domain"] == DOMAIN
    assert entry["result"]["config_entry"]["state"] == "loaded", entry

    owner_panels = send(ha.owner_ws, {"type": "get_panels"})["result"]
    assert PANEL_URL_PATH in owner_panels, sorted(owner_panels)

    guest_ws = ha.inst.ws(ha.guest.access_token)
    try:
        guest_panels = send(guest_ws, {"type": "get_panels"})["result"]
    finally:
        guest_ws.close()
    assert PANEL_URL_PATH in guest_panels, sorted(guest_panels)


def test_running_instance_reports_version_and_image(ha):
    config = ha.inst.rest("GET", "/api/config", token=ha.owner.access_token)
    running = config["version"]
    image = subprocess.run(
        ["podman", "inspect", "--format", "{{.ImageName}} {{.Image}}", ha.inst.name],
        capture_output=True, text=True, check=True,
    ).stdout.strip()
    print(f"\nREQUESTED_VERSION={ha.version} RUNNING_VERSION={running} IMAGE={image}")
    assert running
    if ha.version[0].isdigit():
        assert running == ha.version


def test_non_admin_saves_own_layer_and_is_refused_on_house(ha):
    # The owner (administrator) sets the house layer first.
    house_saved = send(ha.owner_ws, {"type": SETTINGS_PREFIX + "save_house", "settings": HOUSE_LAYER})
    assert house_saved["success"], house_saved

    guest_ws = ha.inst.ws(ha.guest.access_token)
    try:
        own_saved = send(guest_ws, {"type": SETTINGS_PREFIX + "save_user", "settings": GUEST_LAYER})
        assert own_saved["success"], own_saved
        layers = send(guest_ws, {"type": SETTINGS_PREFIX + "get"})["result"]
        assert layers["user"] == GUEST_LAYER
        assert layers["house"] == HOUSE_LAYER

        refused = send(guest_ws, {"type": SETTINGS_PREFIX + "save_house", "settings": {"theme": "black"}})
        assert not refused["success"], refused
        assert refused["error"]["code"] == "unauthorized", refused

        layers_after = send(ha.owner_ws, {"type": SETTINGS_PREFIX + "get"})["result"]
        assert layers_after["house"] == HOUSE_LAYER
    finally:
        guest_ws.close()
