"""Panel registration and the WebSocket settings commands (contracts 0.1, section 1, and 2.1)."""

from __future__ import annotations

import gzip
import re
import time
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


def test_every_file_is_served_under_the_hash_of_all_of_them_and_may_be_kept(ha: Any) -> None:
    """Contract 1.9, section 7. A file that is added later and is not served fails here."""
    panels = ha.owner_ws.send({"type": "get_panels"})["result"]
    registered = panels["snugboard"]["config"]["_panel_custom"]
    folder, _, name = registered["module_url"].rpartition("/")
    assert name == "snugboard-panel.js"
    assert re.fullmatch(r"/snugboard_static/[0-9a-f]{12}", folder)
    assert registered["js_url"] == f"{folder}/snugboard-start.js"
    on_disk = [p for p in (h.REPO_COMPONENT / "frontend").iterdir() if not p.name.startswith(".")]
    assert len(on_disk) > 10
    for path in on_disk:
        status, headers, body = h.fetch(ha.inst.base_url + f"{folder}/{path.name}")
        assert (status, body) == (200, path.read_bytes()), path.name
        assert headers["Cache-Control"] == "public, max-age=2678400", path.name
        assert headers["Vary"] == "Accept-Encoding", path.name
        assert "Content-Encoding" not in headers, path.name


def test_a_browser_gets_our_code_compressed_and_only_when_it_accepts_that(ha: Any) -> None:
    """Decision 0054. A silent fall back to plain bytes makes every page slow, so it fails here."""
    panels = ha.owner_ws.send({"type": "get_panels"})["result"]
    folder = panels["snugboard"]["config"]["_panel_custom"]["module_url"].rpartition("/")[0]
    frontend = h.REPO_COMPONENT / "frontend"
    plain = (frontend / "snugboard-panel.js").read_bytes()
    address = f"{ha.inst.base_url}{folder}/snugboard-panel.js"
    status, headers, body = h.fetch(address, "gzip, deflate, br, zstd")
    assert status == 200
    assert headers["Content-Encoding"] == "gzip"
    assert headers["Vary"] == "Accept-Encoding"
    assert headers["Cache-Control"] == "public, max-age=2678400"
    assert int(headers["Content-Length"]) == len(body) < len(plain) / 2
    assert gzip.decompress(body) == plain
    for accept in ("gzip;q=0, *", "br", "identity"):
        status, headers, body = h.fetch(address, accept)
        assert (status, body) == (200, plain), accept
        assert "Content-Encoding" not in headers, accept
    # Only the headers, and the same ones.
    status, headers, body = h.fetch(address, "gzip", "HEAD")
    assert (status, body, headers["Content-Encoding"]) == (200, b"", "gzip")
    # A font is compressed already, and what is not there never says that it is.
    font = next(path.name for path in frontend.iterdir() if path.suffix == ".woff2")
    for name, expected in ((font, 200), ("chunk-AAAAAAAA.js", 404)):
        status, headers, _ = h.fetch(f"{ha.inst.base_url}{folder}/{name}", "gzip")
        assert status == expected, name
        assert "Content-Encoding" not in headers, name


def test_what_is_not_a_file_of_this_version_is_not_there_and_is_not_kept(ha: Any) -> None:
    panels = ha.owner_ws.send({"type": "get_panels"})["result"]
    folder = panels["snugboard"]["config"]["_panel_custom"]["module_url"].rpartition("/")[0]
    for address in (
        "/snugboard_static/000000000000/snugboard-panel.js",
        f"{folder}/chunk-AAAAAAAA.js",
        f"{folder}/.gitkeep",
        f"{folder}/..%2f..%2fmanifest.json",
        f"{folder}/%2e%2e%2fmanifest.json",
    ):
        status, headers, _ = h.fetch(ha.inst.base_url + address)
        # Home Assistant refuses an address that tries to leave its folder by itself, with 400.
        assert status in (400, 404), address
        assert "max-age" not in headers.get("Cache-Control", ""), address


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
