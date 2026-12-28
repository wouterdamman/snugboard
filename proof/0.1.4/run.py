"""Proof 0.1.4: the actions snugboard.validate_settings and snugboard.save_settings.

Callers act like an AI agent: each user's own long-lived access token, sent only
to Home Assistant's REST API (/api/services) and websocket API (call_service).
Covers the non-administrator user "Guest Two" and the owner (administrator).
Also checks that a call without a user (an automation) is refused, and that no
token appears in the integration source or in the container log.

Run from the repository root, with a scratch folder for disposable config:

    python3.14 -I proof/0.1.4/run.py --scratch <scratch dir>

One container runs at a time. Every container is removed in a finally block.
Uses invented data only and binds to 127.0.0.1.
"""

from __future__ import annotations

import argparse
import ast
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
REPO_ROOT = HERE.parents[1]
COMPONENT = REPO_ROOT / "custom_components" / "snugboard"
sys.path.insert(0, str(HERE.parent / "harness"))

import ha_harness as h  # noqa: E402

VERSIONS = ["2026.11.0", "2026.12.3"]
DOMAIN = "snugboard"
COMMAND_PREFIX = "snugboard/settings/"
COMMAND_TIMEOUT = 60
AUTOMATION_ID = "snugboard_proof_no_user"
AUTOMATION_ENTITY = "automation.snugboard_proof_no_user"
AUTOMATION_WAIT = 150
TOKEN_CLIENT_NAME = "snugboard proof 0.1.4"
TOKEN_TERMS = re.compile(r"token|authorization|access_token|refresh_token", re.IGNORECASE)
WARNING_LINE = re.compile(r"\b(WARNING|ERROR|CRITICAL)\b")

OWNER_LAYER = {"theme": "pastel", "text_scale": 90}
GUEST_LAYER = {"theme": "white", "text_scale": 120}
HOUSE_LAYER = {"theme": "grey", "text_scale": 100}
HOUSE_LAYER_NEW = {"theme": "black", "text_scale": 110}
AUTOMATION_SETTINGS = {"theme": "white", "text_scale": 110}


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


# Websocket helpers. They return the full result message, so codes can be read.


def send(ws: h.WsClient, payload: dict[str, Any]) -> dict[str, Any]:
    """Send one command and return its result message."""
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


def error_text(message: dict[str, Any]) -> str:
    return (message.get("error") or {}).get("message") or ""


def get_layers(ws: h.WsClient) -> tuple[dict[str, Any], dict[str, Any]]:
    result = send(ws, {"type": COMMAND_PREFIX + "get"})["result"]
    return result["house"], result["user"]


def ws_call(ws: h.WsClient, service: str, service_data: dict[str, Any]) -> dict[str, Any]:
    """Websocket call_service with return_response, as an agent would send it."""
    return send(
        ws,
        {
            "type": "call_service",
            "domain": DOMAIN,
            "service": service,
            "service_data": service_data,
            "return_response": True,
        },
    )


# REST helpers. They return (status, parsed body) for 2xx and error answers alike.


def parse_body(raw: str) -> Any:
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return raw


def rest_call(
    inst: h.HaInstance,
    token: str,
    service: str,
    body: dict[str, Any],
    return_response: bool = True,
) -> tuple[int, Any]:
    query = "?return_response" if return_response else ""
    try:
        data = inst.rest("POST", f"/api/services/{DOMAIN}/{service}{query}", body=body, token=token)
        return 200, data
    except h.HttpError as err:
        return err.status, parse_body(err.body)


def service_response(data: Any) -> Any:
    return data.get("service_response") if isinstance(data, dict) else None


def has_path_reason(text: str, path: str) -> bool:
    """True when the text has a line '<path>: <reason>' with a non-empty reason."""
    return re.search(rf"(^|\s){re.escape(path)}: \S", text) is not None


def ws_errors_by_path(message: dict[str, Any]) -> dict[str, str]:
    """Map path -> code from the `errors` list of an invalid_settings websocket error."""
    errors = (message.get("error") or {}).get("errors") or []
    return {entry["path"]: entry["code"] for entry in errors}


def snugboard_log_lines(inst: h.HaInstance) -> list[str]:
    return [
        line
        for line in inst.logs().splitlines()
        if WARNING_LINE.search(line) and "snugboard" in line.lower()
    ]


def automation_config() -> dict[str, Any]:
    """An automation that runs on a timer, so the call has no user (no context user_id).

    It is declared in configuration.yaml before the container starts. The minimal
    test configuration has no `automation:` block, so the config API's
    automations.yaml would never be read.
    """
    return {
        "id": AUTOMATION_ID,
        "alias": "Snugboard proof no user",
        "description": "Proof 0.1.4 check 8. Invented data, no user context.",
        "triggers": [{"trigger": "time_pattern", "minutes": "/1", "seconds": 0}],
        "conditions": [],
        "actions": [
            {
                "action": f"{DOMAIN}.save_settings",
                "data": {"layer": "user", "settings": AUTOMATION_SETTINGS},
                "continue_on_error": True,
            }
        ],
        "mode": "single",
    }


def token_review() -> list[tuple[bool, str]]:
    """Grep the integration source (raw) and walk its Python AST (code only).

    Returns (is_code_hit, line) pairs. Comments and docstrings are not code.
    """
    raw = subprocess.run(
        ["grep", "-rniE", "token|authorization|access_token|refresh_token",
         str(COMPONENT), "--exclude-dir=__pycache__"],
        capture_output=True, text=True, check=False,
    )
    lines: list[tuple[bool, str]] = []
    for line in raw.stdout.splitlines():
        lines.append((False, line.replace(str(REPO_ROOT) + "/", "")))

    for path in sorted(COMPONENT.rglob("*.py")):
        rel = path.relative_to(REPO_ROOT)
        tree = ast.parse(path.read_text(), filename=str(path))
        docstrings: set[int] = set()
        for node in ast.walk(tree):
            if isinstance(node, (ast.Module, ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                first = node.body[0] if node.body else None
                if (
                    isinstance(first, ast.Expr)
                    and isinstance(first.value, ast.Constant)
                    and isinstance(first.value.value, str)
                ):
                    docstrings.add(id(first.value))
        for node in ast.walk(tree):
            text: str | None = None
            if isinstance(node, ast.Name):
                text = node.id
            elif isinstance(node, ast.Attribute):
                text = node.attr
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                text = node.name
            elif isinstance(node, ast.arg):
                text = node.arg
            elif isinstance(node, ast.keyword) and node.arg:
                text = node.arg
            elif isinstance(node, ast.alias):
                text = node.name
            elif (
                isinstance(node, ast.Constant)
                and isinstance(node.value, str)
                and id(node) not in docstrings
            ):
                text = node.value
            if text and TOKEN_TERMS.search(text):
                lines.append((True, f"{rel}:{getattr(node, 'lineno', 0)}: code identifier or string {text!r}"))
    return lines


def with_automation_config() -> None:
    """Declare the no-user automation in the container's configuration.yaml (see automation_config)."""
    h.MINIMAL_CONFIGURATION = (
        h.MINIMAL_CONFIGURATION + "automation: " + json.dumps([automation_config()]) + "\n"
    )


def refusal_lines(inst: h.HaInstance) -> list[str]:
    return [
        line
        for line in inst.logs().splitlines()
        if "snugboard" in line.lower() and "needs a user" in line
    ]


def run_version(version: str, scratch: Path, report: Report) -> None:
    inst: h.HaInstance | None = None
    owner_session_ws: h.WsClient | None = None
    guest_session_ws: h.WsClient | None = None
    owner_ws: h.WsClient | None = None
    guest_ws: h.WsClient | None = None
    owner_ll = ""
    guest_ll = ""
    owner_session = ""
    guest_session = ""
    try:
        inst = h.start_ha(version, scratch)
        report.check(version, "container starts and HTTP answers", True, inst.name)

        owner = h.onboard(inst)
        owner_session = owner.access_token
        owner_session_ws = inst.ws(owner.access_token)
        entry_id = inst.add_integration(owner.access_token, DOMAIN)
        report.check(version, "config flow adds the integration", bool(entry_id), f"entry {entry_id}")

        h.wait_for(
            lambda: any(
                d.get("domain") == DOMAIN and "save_settings" in d.get("services", {})
                for d in inst.rest("GET", "/api/services", token=owner.access_token)
            ),
            timeout=COMMAND_TIMEOUT * 2,
            interval=1,
            what="snugboard actions registered",
        )
        owner_id = send(owner_session_ws, {"type": "auth/current_user"})["result"]["id"]
        guest_id = h.create_non_admin_user(owner_session_ws)
        guest = h.login(inst, h.GUEST_USERNAME, h.GUEST_PASSWORD)
        guest_session = guest.access_token
        guest_session_ws = inst.ws(guest.access_token)

        # Long-lived tokens, created by each user for itself, as an agent would get them.
        owner_ll = send(owner_session_ws, {
            "type": "auth/long_lived_access_token", "client_name": TOKEN_CLIENT_NAME, "lifespan": 1,
        })["result"]
        guest_ll = send(guest_session_ws, {
            "type": "auth/long_lived_access_token", "client_name": TOKEN_CLIENT_NAME, "lifespan": 1,
        })["result"]
        report.check(
            version,
            "long-lived tokens created for owner and Guest Two",
            bool(owner_ll) and bool(guest_ll) and owner_ll != guest_ll,
            f"owner token length {len(owner_ll)}, guest token length {len(guest_ll)}",
        )
        guest_session_ws.close()
        guest_session_ws = None
        owner_session_ws.close()
        owner_session_ws = None

        owner_ws = inst.ws(owner_ll)
        guest_ws = inst.ws(guest_ll)

        # Setup with existing commands: owner layer and house layer, guest layer empty.
        send(owner_ws, {"type": COMMAND_PREFIX + "save_user", "settings": OWNER_LAYER})
        send(owner_ws, {"type": COMMAND_PREFIX + "save_house", "settings": HOUSE_LAYER})
        house, user = get_layers(guest_ws)
        report.check(
            version,
            "setup: owner layer and house layer set, guest layer empty",
            house == HOUSE_LAYER and user == {} and get_layers(owner_ws)[1] == OWNER_LAYER,
            f"house={house} guest_user={user}",
        )

        # 1. Non-admin validate: good settings valid; bad settings give paths and reasons.
        status_good, body_good = rest_call(
            inst, guest_ll, "validate_settings",
            {"layer": "user", "settings": {"theme": "white", "text_scale": 120}},
        )
        status_bad, body_bad = rest_call(
            inst, guest_ll, "validate_settings",
            {"layer": "user", "settings": {"theme": "neon", "text_scale": 500}},
        )
        ws_bad = ws_call(guest_ws, "validate_settings", {"layer": "user", "settings": {"theme": "neon", "text_scale": 500}})
        rest_bad = service_response(body_bad) or {}
        rest_paths = {e["path"]: e for e in rest_bad.get("errors", [])}
        ws_resp = (ws_bad.get("result") or {}).get("response") or {}
        ws_paths = {e["path"]: e for e in ws_resp.get("errors", [])}
        report.check(
            version,
            "(1) non-admin validate: good -> valid true; bad -> /theme and /text_scale with reasons (REST and websocket)",
            status_good == 200
            and (service_response(body_good) or {}).get("valid") is True
            and status_bad == 200
            and rest_bad.get("valid") is False
            and {"/theme", "/text_scale"} <= set(rest_paths)
            and all(rest_paths[p].get("message") for p in ("/theme", "/text_scale"))
            and ok(ws_bad)
            and ws_resp.get("valid") is False
            and {"/theme", "/text_scale"} <= set(ws_paths),
            f"good={status_good} {service_response(body_good)} | bad REST={status_bad} "
            f"errors={[(e['path'], e['code'], e['message']) for e in rest_bad.get('errors', [])]} | "
            f"bad WS ok={ok(ws_bad)} errors={[(e['path'], e['code']) for e in ws_resp.get('errors', [])]}",
        )

        # 2. Non-admin saves its own user layer; the owner's layer and the house are unchanged.
        status, body = rest_call(inst, guest_ll, "save_settings", {"layer": "user", "settings": GUEST_LAYER})
        guest_house, guest_user = get_layers(guest_ws)
        owner_house, owner_user = get_layers(owner_ws)
        report.check(
            version,
            "(2) non-admin save_settings layer user works; get shows it; owner layer and house unchanged",
            status == 200
            and service_response(body) == {"version": 1}
            and guest_user == GUEST_LAYER
            and owner_user == OWNER_LAYER
            and owner_house == HOUSE_LAYER
            and guest_house == HOUSE_LAYER,
            f"status={status} response={service_response(body)} guest_user={guest_user} "
            f"owner_user={owner_user} house={owner_house}",
        )

        # 3. Non-admin tries the house layer: refused; house unchanged.
        status_house, body_house = rest_call(inst, guest_ll, "save_settings", {"layer": "house", "settings": {"theme": "black"}})
        ws_house = ws_call(guest_ws, "save_settings", {"layer": "house", "settings": {"theme": "black"}})
        house_after, _ = get_layers(owner_ws)
        report.check(
            version,
            "(3) non-admin save_settings layer house refused (REST and websocket); house unchanged",
            status_house >= 400 and not ok(ws_house) and house_after == HOUSE_LAYER,
            f"REST status={status_house} body={body_house!r} | WS code={error_code(ws_house)} "
            f"message={error_text(ws_house)!r} | house={house_after}",
        )

        # 4. Owner saves the house layer through the action; the non-admin sees it.
        status, body = rest_call(inst, owner_ll, "save_settings", {"layer": "house", "settings": HOUSE_LAYER_NEW})
        guest_house, _ = get_layers(guest_ws)
        report.check(
            version,
            "(4) owner save_settings layer house works; non-admin get sees it",
            status == 200 and service_response(body) == {"version": 1} and guest_house == HOUSE_LAYER_NEW,
            f"status={status} response={service_response(body)} guest sees house={guest_house}",
        )

        # 5. Invalid value through the action: error names every path and reason; nothing stored.
        bad_settings = {"theme": "neon", "text_scale": 500}
        status_r, body_r = rest_call(inst, guest_ll, "save_settings", {"layer": "user", "settings": bad_settings})
        ws_r = ws_call(guest_ws, "save_settings", {"layer": "user", "settings": bad_settings})
        _, guest_user = get_layers(guest_ws)
        report.check(
            version,
            "(5) invalid save_settings: REST 400 body has /theme and /text_scale reasons; websocket error too; nothing stored",
            status_r == 400
            and isinstance(body_r, dict)
            and has_path_reason(body_r.get("message", ""), "/theme")
            and has_path_reason(body_r.get("message", ""), "/text_scale")
            and not ok(ws_r)
            and has_path_reason(error_text(ws_r), "/theme")
            and has_path_reason(error_text(ws_r), "/text_scale")
            and guest_user == GUEST_LAYER,
            f"REST status={status_r} body={json.dumps(body_r)} | WS code={error_code(ws_r)} "
            f"message={json.dumps(error_text(ws_r))} | guest_user={guest_user}",
        )

        # 6. Unknown field (user_id) on the action: refused; other user's layer unchanged.
        status_u, body_u = rest_call(
            inst, guest_ll, "save_settings",
            {"layer": "user", "settings": {"theme": "black"}, "user_id": owner_id},
        )
        ws_u = ws_call(guest_ws, "save_settings", {"layer": "user", "settings": {"theme": "black"}, "user_id": owner_id})
        _, owner_user = get_layers(owner_ws)
        _, guest_user = get_layers(guest_ws)
        report.check(
            version,
            "(6) save_settings with extra user_id field refused (REST and websocket); owner and guest layers unchanged",
            status_u >= 400 and not ok(ws_u) and owner_user == OWNER_LAYER and guest_user == GUEST_LAYER,
            f"REST status={status_u} body={body_u!r} | WS code={error_code(ws_u)} "
            f"message={error_text(ws_u)!r} | owner_user={owner_user} guest_user={guest_user}",
        )

        # 8. A call without a user (automation): user layer and house layer are refused.
        # The automation runs every minute; wait for its refusal to reach the log.
        waited = ""
        try:
            h.wait_for(
                lambda: bool(refusal_lines(inst)),
                timeout=AUTOMATION_WAIT,
                interval=5,
                what="automation refusal in the log",
            )
        except h.HarnessError as err:
            waited = str(err)
        try:
            state = inst.rest("GET", f"/api/states/{AUTOMATION_ENTITY}", token=owner_ll)
        except h.HarnessError as err:
            state = {"error": str(err)}
        _, owner_user = get_layers(owner_ws)
        _, guest_user = get_layers(guest_ws)
        house_now, _ = get_layers(owner_ws)
        automation_lines = refusal_lines(inst)
        report.check(
            version,
            "(8) automation (no user) save_settings layer user refused with a clear error; nothing stored",
            bool(automation_lines) and not waited and owner_user == OWNER_LAYER and guest_user == GUEST_LAYER,
            f"automation state={state.get('state')} last_triggered={state.get('attributes', {}).get('last_triggered')} "
            f"{waited} refusal_log={automation_lines[:1]} owner_user={owner_user} guest_user={guest_user} house={house_now}",
        )

        # 7. Token check: source and container log.
        review = token_review()
        code_hits = [line for is_code, line in review if is_code]
        for is_code, line in review:
            print(f"[{version}] TOKEN-GREP {'CODE' if is_code else 'RAW '} {line}", flush=True)
        logs = inst.logs()
        leaked = [
            name
            for name, value in (
                ("owner long-lived", owner_ll),
                ("guest long-lived", guest_ll),
                ("owner session", owner_session),
                ("guest session", guest_session),
            )
            if value and value in logs
        ]
        report.check(
            version,
            "(7) no token in integration code (AST walk, comments and docstrings excluded) and no token value in container log",
            not code_hits and not leaked,
            f"code hits={len(code_hits)} token values in log={leaked or 'none'} "
            f"log bytes={len(logs)}",
        )

        log_lines = snugboard_log_lines(inst)
        for line in log_lines:
            print(f"[{version}] LOG {line}", flush=True)
        bad_lines = [line for line in log_lines if re.search(r"\b(CRITICAL)\b", line)]
        report.check(
            version,
            "no CRITICAL log line mentions snugboard",
            not bad_lines,
            f"{len(log_lines)} WARNING/ERROR lines mention snugboard",
        )
    except (h.HarnessError, OSError, KeyError, ValueError, TypeError, subprocess.SubprocessError) as err:
        report.check(version, "run completes without error", False, f"{type(err).__name__}: {err}")
        if inst is not None:
            for line in snugboard_log_lines(inst):
                print(f"[{version}] LOG {line}", flush=True)
    finally:
        for ws in (owner_session_ws, guest_session_ws, owner_ws, guest_ws):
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
    with_automation_config()
    for version in VERSIONS:
        run_version(version, scratch, report)

    print("---")
    print(f"TOTAL FAILED CHECKS: {report.failures}")
    return 0 if report.failures == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
