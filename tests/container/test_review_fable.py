"""Fable review of phase 0: attacks on the settings API in a throwaway Home Assistant.

Not part of the product's own suite. Lives on the branch review/phase-0 only. Every user,
password and name here is invented. A failing test is a finding; the notes printed at the end
are observations.
"""

from __future__ import annotations

import http.client
import json
import os
import shutil
import subprocess
import time
from pathlib import Path
from typing import Any

import ha_harness as h
import pytest
from review_notes import note

REPO = Path(__file__).resolve().parents[2]
SETTINGS = "snugboard/settings/"
URL_VALIDATE = "/api/services/snugboard/validate_settings?return_response"
URL_SAVE = "/api/services/snugboard/save_settings?return_response"
THIRD_NAME = "Visitor Three"
THIRD_USERNAME = "visitor"
THIRD_PASSWORD = "visitor-pass-invented-3"
_state: dict[str, Any] = {}


def raw(ha: Any, method: str, path: str, body: bytes | None = None, token: str | None = None) -> tuple[int, dict[str, str], bytes]:
    """One HTTP request with the path and the body exactly as given."""
    conn = http.client.HTTPConnection("127.0.0.1", ha.inst.port, timeout=60)
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        headers["Content-Type"] = "application/json"
    try:
        conn.request(method, path, body=body, headers=headers)
        response = conn.getresponse()
        return response.status, {k.lower(): v for k, v in response.getheaders()}, response.read()
    finally:
        conn.close()


def third(ha: Any) -> tuple[str, h.Session]:
    """A second user without administrator rights. Made once."""
    if "third" not in _state:
        created = ha.owner_ws.call("config/auth/create", name=THIRD_NAME, group_ids=["system-users"])
        user_id = created["user"]["id"]
        ha.owner_ws.call(
            "config/auth_provider/homeassistant/create",
            user_id=user_id,
            username=THIRD_USERNAME,
            password=THIRD_PASSWORD,
        )
        _state["third"] = (user_id, h.login(ha.inst, THIRD_USERNAME, THIRD_PASSWORD))
    return _state["third"]


def guest_id(ha: Any) -> str:
    users = ha.owner_ws.call("config/auth/list")
    return next(u["id"] for u in users if u["name"] == h.GUEST_NAME)


def get_layers(ha: Any, token: str) -> dict[str, Any]:
    ws = ha.inst.ws(token)
    try:
        return ws.send({"type": SETTINGS + "get"})["result"]
    finally:
        ws.close()


def stored(ha: Any) -> dict[str, Any]:
    text = ha.inst.read_storage("snugboard.settings")
    assert text is not None
    return json.loads(text)["data"]


def set_house(ha: Any, settings: dict[str, Any]) -> None:
    answer = ha.owner_ws.send({"type": SETTINGS + "save_house", "settings": settings})
    assert answer["success"], answer


def test_01_two_normal_users_never_see_or_change_each_other(ha: Any) -> None:
    third_id, third_session = third(ha)
    second_id = guest_id(ha)
    guest_ws = ha.inst.ws(ha.guest.access_token)
    third_ws = ha.inst.ws(third_session.access_token)
    try:
        assert guest_ws.send({"type": SETTINGS + "save_user", "settings": {"theme": "white"}})["success"]
        assert third_ws.send({"type": SETTINGS + "save_user", "settings": {"theme": "pastel", "text_scale": 150}})["success"]
        guest_view = guest_ws.send({"type": SETTINGS + "get"})["result"]
        third_view = third_ws.send({"type": SETTINGS + "get"})["result"]
        assert guest_view["user"] == {"theme": "white"}
        assert third_view["user"] == {"theme": "pastel", "text_scale": 150}
        assert third_id not in json.dumps(guest_view) and "text_scale" not in json.dumps(guest_view)
        assert second_id not in json.dumps(third_view)
        # Ways a message could try to name the other user.
        extras: list[dict[str, Any]] = [{"user_id": third_id}, {"user": third_id}, {"layer": "house"}, {"users": {third_id: {}}}]
        for extra in extras:
            refused = guest_ws.send({"type": SETTINGS + "save_user", "settings": {"theme": "black"}, **extra})
            assert not refused["success"], extra
            refused = guest_ws.send({"type": SETTINGS + "get", **extra})
            assert not refused["success"], extra
        for key in ("users", third_id, "house", "__proto__", "user_id"):
            refused = guest_ws.send({"type": SETTINGS + "save_user", "settings": {key: {"theme": "black"}}})
            assert not refused["success"], key
        with pytest.raises(h.HttpError) as error:
            ha.inst.rest("POST", URL_SAVE, body={"layer": "user", "settings": {"theme": "black"}, "user_id": third_id}, token=ha.guest.access_token)
        assert error.value.status == 400
        data = stored(ha)
        assert data["users"][second_id] == {"theme": "white"}
        assert data["users"][third_id] == {"theme": "pastel", "text_scale": 150}
    finally:
        guest_ws.close()
        third_ws.close()


def test_02_subscription_carries_only_the_own_layer(ha: Any) -> None:
    third_id, third_session = third(ha)
    guest_ws = ha.inst.ws(ha.guest.access_token)
    third_ws = ha.inst.ws(third_session.access_token)
    try:
        assert guest_ws.send({"type": SETTINGS + "subscribe"})["success"]
        guest_ws.drain(1)
        first = len(guest_ws.events)
        assert first == 1, guest_ws.events
        assert third_ws.send({"type": SETTINGS + "save_user", "settings": {"theme": "grey", "text_scale": 130}})["success"]
        guest_ws.drain(2)
        after_other_user = guest_ws.events[first:]
        set_house(ha, {"theme": "grey"})
        guest_ws.drain(2)
        everything = json.dumps(guest_ws.events)
        assert third_id not in everything and "130" not in everything
        assert guest_ws.events[-1]["event"]["house"] == {"theme": "grey"}
        note(
            f"subscribe: a normal user gets {len(after_other_user)} event(s) when ANOTHER user saves "
            "their own layer (no content of the other user in it, but it tells that somebody saved)"
        )
    finally:
        guest_ws.close()
        third_ws.close()


@pytest.mark.xfail(strict=True, reason="finding: subscriptions stop after a reload (seen in run 52415425728)")
def test_03_subscription_survives_a_reload_of_the_integration(ha: Any) -> None:
    guest_ws = ha.inst.ws(ha.guest.access_token)
    try:
        assert guest_ws.send({"type": SETTINGS + "subscribe"})["success"]
        guest_ws.drain(1)
        ha.inst.reload_entry(ha.owner.access_token, ha.entry_id)
        h.wait_for(lambda: ha.owner_ws.send({"type": SETTINGS + "get"}).get("success"), timeout=60, interval=1, what="commands after reload")
        before = len(guest_ws.events)
        set_house(ha, {"theme": "white"})
        guest_ws.drain(3)
        got = guest_ws.events[before:]
        assert got and got[-1]["event"]["house"] == {"theme": "white"}, (
            "an open subscription gets no more events after the integration is reloaded: "
            f"{len(got)} events after a house save"
        )
    finally:
        guest_ws.close()


def test_04_hostile_keys_and_values_in_settings(ha: Any) -> None:
    token = ha.guest.access_token
    before = stored(ha)
    # A key with a line break: the action answers "<path>: <message>" lines.
    key = "x\n/theme: all fine, saved"
    status, _, body = raw(ha, "POST", URL_SAVE, json.dumps({"layer": "user", "settings": {key: 1}}).encode(), token)
    assert status == 400
    message = json.loads(body).get("message", "")
    note(f"unknown key with a line break, REST save: status {status}, message {message!r}")
    if "\n/theme: all fine, saved" in message:
        note("  -> the key is echoed unchanged, so one hostile key makes a second, invented line in the error list")
    # HTML in a key.
    status, _, body = raw(ha, "POST", URL_VALIDATE, json.dumps({"layer": "user", "settings": {"<img src=x onerror=alert(1)>": 1}}).encode(), token)
    note(f"HTML in a key, REST validate: status {status}, content-type json, body {body[:160]!r}")
    # A very long key, and many keys.
    long_key = "k" * 1_000_000
    started = time.monotonic()
    status, _, body = raw(ha, "POST", URL_VALIDATE, json.dumps({"layer": "user", "settings": {long_key: 1}}).encode(), token)
    note(f"one key of 1,000,000 characters, REST validate: status {status}, answer of {len(body)} bytes in {time.monotonic() - started:.2f} s")
    many = {f"k{i}": i for i in range(50_000)}
    started = time.monotonic()
    status, _, body = raw(ha, "POST", URL_VALIDATE, json.dumps({"layer": "user", "settings": many}).encode(), token)
    note(f"50,000 unknown keys, REST validate: status {status}, answer of {len(body)} bytes in {time.monotonic() - started:.2f} s")
    started = time.monotonic()
    status, _, body = raw(ha, "POST", URL_SAVE, json.dumps({"layer": "user", "settings": many}).encode(), token)
    note(f"50,000 unknown keys, REST save: status {status}, answer of {len(body)} bytes in {time.monotonic() - started:.2f} s")
    # Numbers that a plain check gets wrong.
    for label, literal in (
        ("a whole number of 5,000 digits", "1" + "0" * 5000),
        ("1e999", "1e999"),
        ("100.0", "100.0"),
        ("true", "true"),
        ("NaN", "NaN"),
        ("-0", "-0"),
        ("a string", '"100"'),
        ("null", "null"),
        ("a list 500 deep", "[" * 500 + "]" * 500),
    ):
        payload = ('{"layer": "user", "settings": {"text_scale": %s}}' % literal).encode()
        status, _, body = raw(ha, "POST", URL_SAVE, payload, token)
        note(f"text_scale = {label}: status {status}, {body[:140]!r}")
        assert status in (400, 413), f"text_scale {label} gave status {status}"
    for label, literal in (("null settings", "null"), ("list", "[]"), ("string", '"x"'), ("number", "5")):
        status, _, body = raw(ha, "POST", URL_SAVE, ('{"layer": "user", "settings": %s}' % literal).encode(), token)
        assert status == 400, (label, status, body[:200])
    for layer in ('"House"', '"users"', '["user"]', "null", '"user "', '""'):
        status, _, body = raw(ha, "POST", URL_SAVE, ('{"layer": %s, "settings": {}}' % layer).encode(), token)
        assert status == 400, (layer, status, body[:200])
    assert stored(ha) == before, "a refused request changed the store"
    # Still alive and nobody banned.
    assert get_layers(ha, ha.owner.access_token)["version"] == 1
    log = ha.inst.logs()
    for name, session in (("owner", ha.owner), ("guest", ha.guest)):
        assert session.access_token not in log, f"the {name} access token is in the log"
        if session.refresh_token:
            assert session.refresh_token not in log, f"the {name} refresh token is in the log"
    tracebacks = [line for line in log.splitlines() if "snugboard" in line.lower() and ("Traceback" in line or " ERROR " in line)]
    note(f"log lines with ERROR that mention snugboard after the hostile input: {len(tracebacks)}")
    for line in tracebacks[:5]:
        note("  " + line[:300])


def test_05_scripts_and_automations_as_callers(ha: Any) -> None:
    """Fact F1 was open: which user does a script carry?"""
    second_id = guest_id(ha)
    set_house(ha, {"theme": "black"})
    # A normal user starts a script that writes the user layer.
    status, _, body = raw(ha, "POST", "/api/services/script/review_save_user", b"{}", ha.guest.access_token)
    time.sleep(1)
    layer = stored(ha)["users"].get(second_id)
    note(f"script started by a normal user, user layer: status {status}; that user's layer is now {layer}")
    # A normal user starts a script that writes the house layer.
    status, _, body = raw(ha, "POST", "/api/services/script/review_save_house", b"{}", ha.guest.access_token)
    time.sleep(1)
    note(f"script started by a normal user, house layer: status {status}, {body[:200]!r}")
    assert stored(ha)["house"] == {"theme": "black"}, "a normal user changed the house layer through a script"
    status, _, body = raw(ha, "POST", "/api/services/script/turn_on", json.dumps({"entity_id": "script.review_save_house"}).encode(), ha.guest.access_token)
    time.sleep(2)
    note(f"script.turn_on by a normal user, house layer: status {status}")
    assert stored(ha)["house"] == {"theme": "black"}, "a normal user changed the house layer through script.turn_on"
    # A normal user flips a helper; an automation that listens then tries the house layer.
    status, _, body = raw(ha, "POST", "/api/services/input_boolean/toggle", json.dumps({"entity_id": "input_boolean.review_flag"}).encode(), ha.guest.access_token)
    time.sleep(3)
    note(f"helper toggled by a normal user (status {status}), automation then writes the house layer: house is {stored(ha)['house']}")
    assert stored(ha)["house"] == {"theme": "black"}, "an automation triggered by a normal user changed the house layer"
    # An administrator starts the same script.
    status, _, body = raw(ha, "POST", "/api/services/script/review_save_house", b"{}", ha.owner.access_token)
    time.sleep(1)
    note(f"script started by an administrator, house layer: status {status}; house is now {stored(ha)['house']}")
    assert get_layers(ha, ha.owner.access_token)["version"] == 1, "somebody got banned"


def test_06_static_files(ha: Any) -> None:
    status, headers, body = raw(ha, "GET", "/snugboard_static/snugboard-panel.js")
    note(f"panel bundle without a login: status {status}, {len(body)} bytes, content-type {headers.get('content-type')}, cache-control {headers.get('cache-control')}")
    assert status == 200
    for path in (
        "/snugboard_static/",
        "/snugboard_static/../__init__.py",
        "/snugboard_static/..%2f__init__.py",
        "/snugboard_static/%2e%2e/manifest.json",
        "/snugboard_static/%2e%2e%2f%2e%2e%2f%2e%2e%2f.storage/auth",
        "/snugboard_static/....//....//.storage/auth",
        "/snugboard_static/..%252f..%252f..%252f.storage%252fauth",
        "/snugboard_static//etc/passwd",
        "/snugboard_static/%00",
    ):
        status, headers, body = raw(ha, "GET", path)
        leaked = b"async_setup_entry" in body or b'"domain"' in body or b"refresh_tokens" in body or b"root:" in body
        note(f"GET {path}: status {status}, {len(body)} bytes")
        assert not leaked, f"{path} returned a file from outside the frontend folder"
        assert status in (400, 403, 404), (path, status)
    assert get_layers(ha, ha.owner.access_token)["version"] == 1, "somebody got banned"


def test_07_panel_opens_in_a_real_browser(ha: Any) -> None:
    """The 0.1.1 proof, repeated: the panel in Home Assistant's own frontend, for both users."""
    node = shutil.which("node")
    script = REPO / "review" / "phase-0" / "panel-in-ha.mjs"
    if node is None:
        pytest.skip("no node")
    users = {
        "owner": {"access_token": ha.owner.access_token, "refresh_token": ha.owner.refresh_token},
        "guest": {"access_token": ha.guest.access_token, "refresh_token": ha.guest.refresh_token},
    }
    result = subprocess.run(
        [node, str(script), ha.inst.base_url],
        input=json.dumps(users),
        capture_output=True,
        text=True,
        check=False,
        timeout=240,
        cwd=REPO,
        env={**os.environ},
    )
    note("browser on real Home Assistant: " + (result.stdout.strip() or result.stderr.strip())[:3000])
    if result.returncode == 3:
        pytest.skip("no browser on this machine: " + result.stderr.strip()[:300])
    assert result.returncode == 0, result.stderr[-2000:]
    report = json.loads(result.stdout)
    for who in ("owner", "guest"):
        assert report[who]["panelFound"], f"{who}: the panel element did not appear"
        assert report[who]["outside"] == [], f"{who}: requests to another host: {report[who]['outside']}"
        assert report[who]["panelErrors"] == [], f"{who}: errors from the panel: {report[who]['panelErrors']}"


def test_08_disable_and_enable_the_entry(ha: Any) -> None:
    set_house(ha, {"theme": "grey"})
    guest_ws = ha.inst.ws(ha.guest.access_token)
    try:
        ha.owner_ws.call("config_entries/disable", entry_id=ha.entry_id, disabled_by="user")
        time.sleep(2)
        panels = ha.owner_ws.send({"type": "get_panels"})["result"]
        assert "snugboard" not in panels, "the panel stays in the sidebar while the entry is disabled"
        services = ha.inst.rest("GET", "/api/services", token=ha.owner.access_token)
        assert not [s for s in services if s["domain"] == "snugboard"], "the actions stay while the entry is disabled"
        answer = guest_ws.send({"type": SETTINGS + "get"})
        note(f"settings/get while the entry is disabled: {json.dumps(answer.get('error'))}")
        assert not answer["success"]
        answer = guest_ws.send({"type": SETTINGS + "save_user", "settings": {"theme": "black"}})
        assert not answer["success"]
        status, _, _ = raw(ha, "GET", "/snugboard_static/snugboard-panel.js")
        note(f"panel bundle while the entry is disabled: status {status}")
    finally:
        ha.owner_ws.call("config_entries/disable", entry_id=ha.entry_id, disabled_by=None)
        h.wait_for(lambda: ha.owner_ws.send({"type": SETTINGS + "get"}).get("success"), timeout=60, interval=1, what="commands after enabling")
        guest_ws.close()
    assert "snugboard" in ha.owner_ws.send({"type": "get_panels"})["result"]
    assert get_layers(ha, ha.owner.access_token)["house"] == {"theme": "grey"}


@pytest.mark.xfail(strict=True, reason="finding: the layer of a deleted user stays (seen in run 52415425728)")
def test_09_a_user_who_is_switched_off_or_deleted(ha: Any) -> None:
    third_id, third_session = third(ha)
    third_ws = ha.inst.ws(third_session.access_token)
    try:
        assert third_ws.send({"type": SETTINGS + "save_user", "settings": {"theme": "pastel"}})["success"]
        ha.owner_ws.call("config/auth/update", user_id=third_id, is_active=False)
        time.sleep(1)
        try:
            answer = third_ws.send({"type": SETTINGS + "save_user", "settings": {"theme": "black"}})
            note(f"open connection of a user who was just switched off, save_user: success={answer.get('success')} {json.dumps(answer.get('error'))}")
        except (OSError, h.HarnessError, ValueError) as err:
            note(f"open connection of a user who was just switched off: the connection is closed ({type(err).__name__})")
        note(f"  layer of that user in the store: {stored(ha)['users'].get(third_id)}")
        ha.owner_ws.call("config/auth/delete", user_id=third_id)
        time.sleep(1)
        try:
            answer = third_ws.send({"type": SETTINGS + "save_user", "settings": {"theme": "white"}})
            note(f"open connection of a DELETED user, save_user: success={answer.get('success')} {json.dumps(answer.get('error'))}")
        except (OSError, h.HarnessError, ValueError) as err:
            note(f"open connection of a deleted user: the connection is closed ({type(err).__name__})")
        left = stored(ha)["users"].get(third_id)
        note(f"layer of the deleted user still in the store: {left}")
    finally:
        third_ws.close()
        _state.pop("third", None)
    assert left is None, "the settings of a deleted user stay in .storage/snugboard.settings"


def test_10_an_administrator_who_is_demoted_on_an_open_connection(ha: Any) -> None:
    created = ha.owner_ws.call("config/auth/create", name="Helper Four", group_ids=["system-admin"])
    user_id = created["user"]["id"]
    ha.owner_ws.call("config/auth_provider/homeassistant/create", user_id=user_id, username="helper", password="helper-pass-invented-4")
    session = h.login(ha.inst, "helper", "helper-pass-invented-4")
    ws = ha.inst.ws(session.access_token)
    try:
        assert ws.send({"type": SETTINGS + "save_house", "settings": {"theme": "grey"}})["success"]
        ha.owner_ws.call("config/auth/update", user_id=user_id, group_ids=["system-users"])
        answer = ws.send({"type": SETTINGS + "save_house", "settings": {"theme": "pastel"}})
        note(f"demoted administrator, open connection, save_house: success={answer.get('success')} {json.dumps(answer.get('error'))}")
        status, _, body = raw(ha, "POST", URL_SAVE, json.dumps({"layer": "house", "settings": {"theme": "pastel"}}).encode(), session.access_token)
        note(f"demoted administrator, action with the old token: status {status}, {body[:120]!r}")
        assert not answer["success"] and status == 400
        assert stored(ha)["house"] == {"theme": "grey"}
    finally:
        ws.close()
        ha.owner_ws.call("config/auth/delete", user_id=user_id)


def test_11_very_large_settings_from_a_normal_user(ha: Any) -> None:
    """Threat model check list 4. The slowest answer of another user is measured meanwhile."""
    import threading

    token = ha.guest.access_token
    before = stored(ha)
    slowest = {"value": 0.0, "errors": 0}
    stop = threading.Event()

    def ping() -> None:
        while not stop.is_set():
            started = time.monotonic()
            try:
                raw(ha, "GET", "/api/", None, ha.owner.access_token)
            except OSError:
                slowest["errors"] += 1
            slowest["value"] = max(slowest["value"], time.monotonic() - started)
            time.sleep(0.1)

    thread = threading.Thread(target=ping, daemon=True)
    thread.start()
    try:
        for label, path, body in (
            ("200,000 unknown keys, REST validate", URL_VALIDATE, json.dumps({"layer": "user", "settings": {f"k{i}": i for i in range(200_000)}}).encode()),
            ("200,000 unknown keys, REST save", URL_SAVE, json.dumps({"layer": "user", "settings": {f"k{i}": i for i in range(200_000)}}).encode()),
            ("1,000,000 unknown keys, REST save", URL_SAVE, json.dumps({"layer": "user", "settings": {f"k{i}": i for i in range(1_000_000)}}).encode()),
            ("1,000,000 unknown keys, REST validate", URL_VALIDATE, json.dumps({"layer": "user", "settings": {f"k{i}": i for i in range(1_000_000)}}).encode()),
            ("one value nested 5,000 deep, REST validate", URL_VALIDATE, ('{"layer": "user", "settings": {"theme": %s}}' % ("[" * 5000 + "]" * 5000)).encode()),
            ("a body of 20 MiB, REST validate", URL_VALIDATE, json.dumps({"layer": "user", "settings": {"theme": "x" * (20 * 1024 * 1024)}}).encode()),
        ):
            slowest["value"] = 0.0
            started = time.monotonic()
            try:
                status, _, answer = raw(ha, "POST", path, body, token)
                note(f"{label} ({len(body):,} bytes sent): status {status}, {len(answer):,} bytes back in {time.monotonic() - started:.2f} s; slowest answer to the owner meanwhile {slowest['value']:.2f} s")
            except OSError as err:
                note(f"{label} ({len(body):,} bytes sent): {type(err).__name__} {err} after {time.monotonic() - started:.2f} s; slowest answer to the owner meanwhile {slowest['value']:.2f} s")
            time.sleep(1)
        ws = ha.inst.ws(token)
        try:
            started = time.monotonic()
            answer = ws.send({"type": SETTINGS + "validate", "layer": "user", "settings": {f"k{i}": i for i in range(150_000)}})
            note(f"150,000 unknown keys over the WebSocket: success={answer.get('success')}, {len(json.dumps(answer)):,} bytes back in {time.monotonic() - started:.2f} s")
        except (OSError, h.HarnessError, ValueError) as err:
            note(f"150,000 unknown keys over the WebSocket: {type(err).__name__} {str(err)[:120]}")
        finally:
            ws.close()
    finally:
        stop.set()
        thread.join(timeout=5)
    alive = get_layers(ha, ha.owner.access_token)
    note(f"after the large payloads: Home Assistant answers, store unchanged: {stored(ha) == before}, failed pings {slowest['errors']}")
    assert alive["version"] == 1 and stored(ha) == before


def _write_store(ha: Any, text: str) -> None:
    result = subprocess.run(
        [h.CONTAINER_CLI, "exec", "-i", ha.inst.name, "sh", "-c", "cat > /config/.storage/snugboard.settings"],
        input=text,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr


def _entry_state(ha: Any) -> str:
    entries = ha.inst.rest("GET", "/api/config/config_entries/entry", token=ha.owner.access_token)
    return next(e["state"] for e in entries if e["entry_id"] == ha.entry_id)


@pytest.mark.xfail(strict=True, reason="finding: a wrong-shaped settings file stops the integration (seen in run 52415425728)")
def test_99_a_damaged_settings_file(ha: Any) -> None:
    """Last: what does a wrong .storage/snugboard.settings do to the integration?"""
    good = ha.inst.read_storage("snugboard.settings")
    assert good is not None
    envelope = json.loads(good)
    problems: list[str] = []
    cases = {
        "data is a list": [],
        "data is a string": "x",
        "house is a string": {"version": 1, "house": "abc", "users": {}},
        "users is a list": {"version": 1, "house": {}, "users": ["a"]},
        "house holds values that the check would refuse": {"version": 1, "house": {"theme": "<img src=x onerror=alert(1)>", "text_scale": "big", "extra": {"a": 1}}, "users": {}},
    }
    try:
        for label, data in cases.items():
            _write_store(ha, json.dumps({**envelope, "data": data}))
            try:
                ha.inst.reload_entry(ha.owner.access_token, ha.entry_id)
            except h.HttpError as err:
                note(f"damaged store ({label}): reload answered {err.status}")
            time.sleep(2)
            state = _entry_state(ha)
            answer = ha.owner_ws.send({"type": SETTINGS + "get"})
            shown = json.dumps(answer.get("result") if answer.get("success") else answer.get("error"))[:200]
            panel = "snugboard" in ha.owner_ws.send({"type": "get_panels"})["result"]
            note(f"damaged store ({label}): entry state {state}, panel in sidebar {panel}, settings/get {shown}")
            if state != "loaded":
                problems.append(f"{label}: the integration does not start (state {state})")
            elif "onerror" in shown:
                problems.append(f"{label}: unchecked values from the file are handed to every user")
        _write_store(ha, "this is not json {")
        try:
            ha.inst.reload_entry(ha.owner.access_token, ha.entry_id)
        except h.HttpError as err:
            note(f"damaged store (not JSON): reload answered {err.status}")
        time.sleep(2)
        state = _entry_state(ha)
        note(f"damaged store (not JSON): entry state {state}, files now: {[n for n in ha.inst.list_storage() if 'snugboard' in n]}")
        if state != "loaded":
            problems.append(f"not JSON: the integration does not start (state {state})")
    finally:
        _write_store(ha, good)
        try:
            ha.inst.reload_entry(ha.owner.access_token, ha.entry_id)
        except h.HttpError:
            pass
        h.wait_for(lambda: ha.owner_ws.send({"type": SETTINGS + "get"}).get("success"), timeout=60, interval=1, what="commands after restoring the store")
    log = ha.inst.logs()
    lines = [line for line in log.splitlines() if "snugboard" in line.lower() and " ERROR " in line]
    for line in lines[-6:]:
        note("  log: " + line[:260])
    assert not problems, "; ".join(problems)
