"""Proof 0.1.3: per-user store with two users. A non-administrator saves their own
layer and is refused on the house layer. The user comes from the connection,
never from the message.

Run from the repository root, with a scratch folder for disposable config:

    python3.14 -I proof/0.1.3/run.py --scratch <scratch dir>

One container runs at a time. Every container is removed in a finally block.
Uses invented data only and binds to 127.0.0.1.
"""

from __future__ import annotations

import argparse
import json
import re
import socket
import subprocess
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "harness"))

import ha_harness as h  # noqa: E402

VERSIONS = ["2026.11.0", "2026.12.3"]
DOMAIN = "snugboard"
COMMAND_PREFIX = "snugboard/settings/"
WARNING_LINE = re.compile(r"\b(WARNING|ERROR|CRITICAL)\b")
COMMAND_TIMEOUT = 60
EVENT_TIMEOUT = 20

OWNER_LAYER = {"theme": "pastel", "text_scale": 90}
GUEST_LAYER = {"theme": "white", "text_scale": 120}
GUEST_LAYER_AFTER_RELOAD = {"theme": "grey", "text_scale": 100}
HOUSE_LAYER = {"theme": "grey"}
HOUSE_LAYER_AFTER_SUBSCRIBE = {"theme": "black"}


class Report:
    """Collects one PASS or FAIL line per check."""

    def __init__(self) -> None:
        self.failures = 0

    def check(self, version: str, name: str, ok: bool, detail: str = "") -> None:
        line = f"[{version}] {'PASS' if ok else 'FAIL'} {name}"
        if detail:
            line += f" - {detail}"
        print(line, flush=True)
        if not ok:
            self.failures += 1


# Raw websocket helpers. They return the full result message, so the proof can
# read error codes. They use the harness client's framing and id counter.


def send(ws: h.WsClient, payload: dict[str, Any]) -> dict[str, Any]:
    """Send one command (payload has `type` and its fields) and return its result message."""
    ws._next_id += 1
    msg_id = ws._next_id
    ws._send_json({"id": msg_id, **payload})
    while True:
        message = ws._recv_json()
        if message.get("type") == "result" and message.get("id") == msg_id:
            return message


def ok(message: dict[str, Any]) -> bool:
    return bool(message.get("success"))


def error_code(message: dict[str, Any]) -> str | None:
    if message.get("success"):
        return None
    return (message.get("error") or {}).get("code")


def error_paths(message: dict[str, Any]) -> dict[str, str]:
    """Map path -> code for every entry in the `errors` list of an invalid_settings error."""
    errors = (message.get("error") or {}).get("errors") or []
    return {entry["path"]: entry["code"] for entry in errors}


def get_layers(ws: h.WsClient) -> tuple[dict[str, Any], dict[str, Any]]:
    result = send(ws, {"type": COMMAND_PREFIX + "get"})["result"]
    return result["house"], result["user"]


def subscribe(ws: h.WsClient) -> tuple[int, list[dict[str, Any]]]:
    """Subscribe and return (subscription id, events received before the result)."""
    ws._next_id += 1
    sub_id = ws._next_id
    ws._send_json({"id": sub_id, "type": COMMAND_PREFIX + "subscribe"})
    events: list[dict[str, Any]] = []
    while True:
        message = ws._recv_json()
        if message.get("id") != sub_id:
            continue
        if message.get("type") == "event":
            events.append(message["event"])
        elif message.get("type") == "result":
            return sub_id, events


def next_event(ws: h.WsClient, sub_id: int) -> dict[str, Any] | None:
    """Return the next event of a subscription, or None when none arrives in time."""
    ws._sock.settimeout(EVENT_TIMEOUT)
    try:
        while True:
            message = ws._recv_json()
            if message.get("id") == sub_id and message.get("type") == "event":
                return message["event"]
    except socket.timeout:
        return None
    finally:
        ws._sock.settimeout(COMMAND_TIMEOUT)


def snugboard_log_lines(inst: h.HaInstance) -> list[str]:
    """Return container log lines at WARNING or above that mention snugboard."""
    return [
        line
        for line in inst.logs().splitlines()
        if WARNING_LINE.search(line) and "snugboard" in line.lower()
    ]


def run_version(version: str, scratch: Path, report: Report) -> None:
    inst: h.HaInstance | None = None
    owner_ws: h.WsClient | None = None
    guest_ws: h.WsClient | None = None
    sub_ws: h.WsClient | None = None
    try:
        inst = h.start_ha(version, scratch)
        report.check(version, "container starts and HTTP answers", True, inst.name)

        owner = h.onboard(inst)
        owner_ws = inst.ws(owner.access_token)
        entry_id = inst.add_integration(owner.access_token, DOMAIN)
        report.check(version, "config flow adds the integration", bool(entry_id), f"entry {entry_id}")

        # Entry setup runs in the background after the flow returns.
        h.wait_for(
            lambda: ok(send(owner_ws, {"type": COMMAND_PREFIX + "get"})),
            timeout=COMMAND_TIMEOUT * 2,
            interval=1,
            what="settings commands registered",
        )

        owner_id = send(owner_ws, {"type": "auth/current_user"})["result"]["id"]
        guest_id = h.create_non_admin_user(owner_ws)
        guest = h.login(inst, h.GUEST_USERNAME, h.GUEST_PASSWORD)
        guest_ws = inst.ws(guest.access_token)
        report.check(version, "non-admin user 'Guest Two' logs in", guest_id != owner_id, f"guest {guest_id}")

        # 1. Owner saves its own layer; the house layer stays empty.
        r = send(owner_ws, {"type": COMMAND_PREFIX + "save_user", "settings": OWNER_LAYER})
        house, user = get_layers(owner_ws)
        report.check(
            version,
            "(1) owner save_user then get shows own layer, house empty",
            ok(r) and house == {} and user == OWNER_LAYER,
            f"save ok={ok(r)} house={house} user={user}",
        )

        # 2. Owner saves the house layer; the non-admin sees it.
        r = send(owner_ws, {"type": COMMAND_PREFIX + "save_house", "settings": HOUSE_LAYER})
        house, user = get_layers(guest_ws)
        report.check(
            version,
            "(2) owner save_house works, non-admin get sees house",
            ok(r) and house == HOUSE_LAYER and user == {},
            f"save ok={ok(r)} house={house} user={user}",
        )

        # 3. Non-admin saves its own layer; the layers stay separate.
        r = send(guest_ws, {"type": COMMAND_PREFIX + "save_user", "settings": GUEST_LAYER})
        _, owner_user = get_layers(owner_ws)
        _, guest_user = get_layers(guest_ws)
        report.check(
            version,
            "(3) non-admin save_user works, layers stay separate",
            ok(r) and owner_user == OWNER_LAYER and guest_user == GUEST_LAYER,
            f"save ok={ok(r)} owner_user={owner_user} guest_user={guest_user}",
        )

        # 4. Non-admin tries the house layer; refused and nothing changes.
        r = send(guest_ws, {"type": COMMAND_PREFIX + "save_house", "settings": {"theme": "black"}})
        house, _ = get_layers(owner_ws)
        report.check(
            version,
            "(4) non-admin save_house refused with unauthorized, house unchanged",
            error_code(r) == "unauthorized" and house == HOUSE_LAYER,
            f"code={error_code(r)} house={house}",
        )

        # 5a. A user_id in the message itself is refused (extra key in the message).
        r = send(
            guest_ws,
            {"type": COMMAND_PREFIX + "save_user", "settings": {"theme": "black"}, "user_id": owner_id},
        )
        _, owner_user = get_layers(owner_ws)
        report.check(
            version,
            "(5a) non-admin save_user with user_id field refused as invalid_format",
            error_code(r) == "invalid_format" and owner_user == OWNER_LAYER,
            f"code={error_code(r)} owner_user={owner_user}",
        )

        # 5b. A user_id inside settings is an unknown key.
        r = send(
            guest_ws,
            {"type": COMMAND_PREFIX + "save_user", "settings": {"theme": "black", "user_id": owner_id}},
        )
        paths = error_paths(r)
        _, owner_user = get_layers(owner_ws)
        _, guest_user = get_layers(guest_ws)
        report.check(
            version,
            "(5b) user_id inside settings gives unknown_key at /user_id, owner layer unchanged",
            error_code(r) == "invalid_settings"
            and paths.get("/user_id") == "unknown_key"
            and owner_user == OWNER_LAYER
            and guest_user == GUEST_LAYER,
            f"code={error_code(r)} errors={paths} owner_user={owner_user}",
        )

        # 6. Invalid values are refused and nothing is stored.
        r_scale = send(owner_ws, {"type": COMMAND_PREFIX + "save_user", "settings": {"text_scale": 500}})
        r_theme = send(owner_ws, {"type": COMMAND_PREFIX + "save_user", "settings": {"theme": "neon"}})
        scale_entry = next(
            (e for e in (r_scale.get("error") or {}).get("errors", []) if e["path"] == "/text_scale"),
            None,
        )
        theme_entry = next(
            (e for e in (r_theme.get("error") or {}).get("errors", []) if e["path"] == "/theme"),
            None,
        )
        _, owner_user = get_layers(owner_ws)
        report.check(
            version,
            "(6) text_scale 500 -> invalid_settings at /text_scale with reason; theme neon -> /theme",
            error_code(r_scale) == "invalid_settings"
            and scale_entry is not None
            and bool(scale_entry["message"])
            and error_code(r_theme) == "invalid_settings"
            and theme_entry is not None
            and bool(theme_entry["message"]),
            f"scale={scale_entry} theme={theme_entry}",
        )
        report.check(
            version,
            "(6) invalid values are not stored",
            owner_user == OWNER_LAYER,
            f"owner_user={owner_user}",
        )

        # 7. validate returns the same errors and stores nothing.
        r = send(
            owner_ws,
            {"type": COMMAND_PREFIX + "validate", "layer": "user", "settings": {"theme": "neon", "text_scale": 500}},
        )
        result = r.get("result") or {}
        validate_paths = {e["path"]: e["code"] for e in result.get("errors", [])}
        valid_ok = send(
            owner_ws,
            {"type": COMMAND_PREFIX + "validate", "layer": "house", "settings": {"theme": "white", "text_scale": 100}},
        )
        _, owner_user = get_layers(owner_ws)
        report.check(
            version,
            "(7) validate reports the same errors, valid true for good settings, nothing stored",
            ok(r)
            and result.get("valid") is False
            and validate_paths == {"/theme": "not_one_of", "/text_scale": "out_of_range"}
            and (valid_ok.get("result") or {}).get("valid") is True
            and owner_user == OWNER_LAYER,
            f"errors={validate_paths} good={valid_ok.get('result')} owner_user={owner_user}",
        )

        # 8. Subscribe: the non-admin gets the house layer and only its own layer.
        sub_ws = inst.ws(guest.access_token)
        sub_id, initial = subscribe(sub_ws)
        r = send(owner_ws, {"type": COMMAND_PREFIX + "save_house", "settings": HOUSE_LAYER_AFTER_SUBSCRIBE})
        event = next_event(sub_ws, sub_id)
        all_events = json.dumps(initial + ([event] if event else []))
        report.check(
            version,
            "(8) subscribe: non-admin gets house change and own layer, never the owner's",
            ok(r)
            and event is not None
            and set(event.keys()) == {"version", "house", "user"}
            and event["house"] == HOUSE_LAYER_AFTER_SUBSCRIBE
            and event["user"] == GUEST_LAYER
            and "pastel" not in all_events
            and "owner" not in all_events.lower(),
            f"initial={len(initial)} event={event}",
        )

        # 9. Reload: the layers survive and the commands still work.
        inst.reload_entry(owner.access_token, entry_id)
        h.wait_for(
            lambda: ok(send(owner_ws, {"type": COMMAND_PREFIX + "get"})),
            timeout=COMMAND_TIMEOUT * 2,
            interval=1,
            what="settings commands after reload",
        )
        owner_house, owner_user = get_layers(owner_ws)
        guest_house, guest_user = get_layers(guest_ws)
        r = send(guest_ws, {"type": COMMAND_PREFIX + "save_user", "settings": GUEST_LAYER_AFTER_RELOAD})
        _, guest_user_after = get_layers(guest_ws)
        report.check(
            version,
            "(9) reload keeps house and both user layers; commands still work",
            owner_house == HOUSE_LAYER_AFTER_SUBSCRIBE
            and owner_user == OWNER_LAYER
            and guest_house == HOUSE_LAYER_AFTER_SUBSCRIBE
            and guest_user == GUEST_LAYER
            and ok(r)
            and guest_user_after == GUEST_LAYER_AFTER_RELOAD,
            f"owner_house={owner_house} owner_user={owner_user} guest_user={guest_user} "
            f"after_write={guest_user_after}",
        )

        # 10. The file on disk: its shape, invented data only.
        stored_path = inst.config_dir / ".storage" / "snugboard.settings"
        stored = json.loads(stored_path.read_text())
        data = stored.get("data") or {}
        report.check(
            version,
            "(10) .storage/snugboard.settings has envelope version 1 and data {version, house, users}",
            stored.get("version") == 1
            and stored.get("key") == "snugboard.settings"
            and data.get("version") == 1
            and data.get("house") == HOUSE_LAYER_AFTER_SUBSCRIBE
            and set(data.get("users", {})) == {owner_id, guest_id}
            and data["users"][owner_id] == OWNER_LAYER
            and data["users"][guest_id] == GUEST_LAYER_AFTER_RELOAD,
            f"file shape: {json.dumps(stored, sort_keys=True)}",
        )

        log_lines = snugboard_log_lines(inst)
        bad_lines = [line for line in log_lines if re.search(r"\b(ERROR|CRITICAL)\b", line)]
        report.check(
            version,
            "no ERROR or CRITICAL log line mentions snugboard",
            not bad_lines,
            f"{len(log_lines)} WARNING/ERROR lines mention snugboard",
        )
        for line in log_lines:
            print(f"[{version}] LOG {line}", flush=True)
    except (h.HarnessError, subprocess.SubprocessError, OSError, KeyError, ValueError, TypeError) as err:
        report.check(version, "run completes without error", False, f"{type(err).__name__}: {err}")
        if inst is not None:
            for line in snugboard_log_lines(inst):
                print(f"[{version}] LOG {line}", flush=True)
    finally:
        for ws in (sub_ws, guest_ws, owner_ws):
            if ws is not None:
                ws.close()
        if inst is not None:
            inst.stop()
            report.check(version, "container and config dir removed", True, inst.name)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--scratch", required=True, type=Path, help="scratch folder for disposable config")
    args = parser.parse_args()
    scratch: Path = args.scratch
    scratch.mkdir(parents=True, exist_ok=True)

    report = Report()
    for version in VERSIONS:
        run_version(version, scratch, report)

    print("---")
    print(f"TOTAL FAILED CHECKS: {report.failures}")
    return 0 if report.failures == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
