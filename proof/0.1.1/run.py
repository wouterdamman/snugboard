"""Proof 0.1.1: an empty panel registered by the Snugboard integration opens on
Home Assistant 2026.11.0 and 2026.12.3 and survives a reload of the integration.

Run from the repository root, with a scratch folder for disposable config:

    python3.14 -I proof/0.1.1/run.py --scratch <scratch dir>

One container runs at a time. Every container is removed in a finally block.
Uses invented data only and binds to 127.0.0.1.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "harness"))

import ha_harness as h  # noqa: E402

VERSIONS = ["2026.11.0", "2026.12.3"]
PANEL = "snugboard"
DOMAIN = "snugboard"
WARNING_LINE = re.compile(r"\b(WARNING|ERROR|CRITICAL)\b")
BROWSER_TIMEOUT_MS = 90_000


class Report:
    """Collects one PASS or FAIL line per check."""

    def __init__(self) -> None:
        self.failures = 0
        self.lines: list[str] = []

    def check(self, version: str, name: str, ok: bool, detail: str = "") -> None:
        status = "PASS" if ok else "FAIL"
        line = f"[{version}] {status} {name}"
        if detail:
            line += f" - {detail}"
        print(line, flush=True)
        self.lines.append(line)
        if not ok:
            self.failures += 1


def http_status(url: str) -> tuple[int, int]:
    """Return (status, body length) for a GET without auth."""
    with urllib.request.urlopen(url, timeout=30) as response:
        return response.status, len(response.read())


def panel_summary(panels: dict) -> dict | None:
    """Return the fields of the snugboard panel that the proof checks."""
    panel = panels.get(PANEL)
    if panel is None:
        return None
    custom = (panel.get("config") or {}).get("_panel_custom") or {}
    return {
        "component_name": panel.get("component_name"),
        "webcomponent": custom.get("name"),
        "module_url": custom.get("module_url"),
        "handle_safe_area": custom.get("handle_safe_area"),
    }


def wait_for_panel(ws: h.WsClient, present: bool, timeout: float = 60) -> dict:
    """Poll get_panels until the snugboard panel is present or absent."""

    def ready() -> bool:
        panels = ws.call("get_panels")
        return (PANEL in panels) == present

    h.wait_for(ready, timeout=timeout, interval=1, what=f"panel present={present}")
    return ws.call("get_panels")


def browser_check(
    inst: h.HaInstance,
    session: h.Session,
    screenshot: Path,
) -> dict:
    """Open the panel in headless Chrome through the browser-check script."""
    tokens = json.dumps(
        {
            "access_token": session.access_token,
            "token_type": "Bearer",
            "expires_in": session.expires_in or 1800,
            "hassUrl": inst.base_url,
            "clientId": inst.client_id,
            "expires": int(time.time() * 1000) + (session.expires_in or 1800) * 1000,
            "refresh_token": session.refresh_token or "",
        }
    )
    payload = json.dumps(
        {
            "url": f"{inst.base_url}/{PANEL}",
            "tokens": tokens,
            "screenshot": str(screenshot),
            "expectText": "Snugboard panel ok",
            "timeoutMs": BROWSER_TIMEOUT_MS,
        }
    )
    completed = subprocess.run(
        ["node", str(HERE / "browser-check.mjs"), payload],
        capture_output=True,
        text=True,
        timeout=BROWSER_TIMEOUT_MS // 1000 + 180,
        check=False,
    )
    lines = [line for line in completed.stdout.splitlines() if line.startswith("{")]
    if completed.returncode != 0 or not lines:
        return {"found": False, "text": "", "error": completed.stderr.strip()[-600:]}
    return json.loads(lines[-1])


def run_version(version: str, scratch: Path, report: Report) -> None:
    inst: h.HaInstance | None = None
    ws: h.WsClient | None = None
    try:
        inst = h.start_ha(version, scratch)
        report.check(version, "container starts and HTTP answers", True, inst.name)

        owner = h.onboard(inst)
        report.check(version, "onboarding creates owner and returns tokens", True)

        ws = inst.ws(owner.access_token)
        entry_id = inst.add_integration(owner.access_token, DOMAIN)
        report.check(version, "config flow adds the integration", bool(entry_id), f"entry {entry_id}")
        # Entry setup runs as a background task after the flow returns.
        wait_for_panel(ws, present=True)

        # (i) panel registration
        panels = ws.call("get_panels")
        summary = panel_summary(panels)
        ok_i = (
            summary is not None
            and summary["component_name"] == "custom"
            and summary["webcomponent"] == "snugboard-panel"
            and bool(summary["module_url"])
            and summary["handle_safe_area"] is True
        )
        report.check(version, "(i) get_panels has snugboard as custom panel", ok_i, json.dumps(summary))

        # (ii) static file
        status, size = http_status(f"{inst.base_url}/snugboard_static/snugboard-panel.js")
        report.check(version, "(ii) GET /snugboard_static/snugboard-panel.js", status == 200, f"status {status}, {size} bytes")

        # (iii) browser shows the panel
        shot_before = scratch / f"screenshot-{version}-before-reload.png"
        seen = browser_check(inst, owner, shot_before)
        report.check(
            version,
            "(iii) headless Chrome shows 'Snugboard panel ok' in the shadow DOM",
            "Snugboard panel ok" in seen.get("text", ""),
            f"found={seen.get('found')} text={seen.get('text', '')[-60:]!r} "
            f"pageErrors={seen.get('pageErrors', [])[:2]} error={seen.get('error', '')!r} "
            f"screenshot={shot_before}",
        )

        # (iv) reload of the integration
        inst.reload_entry(owner.access_token, entry_id)
        report.check(version, "(iv) reload request accepted", True)
        panels = wait_for_panel(ws, present=True)
        summary_after = panel_summary(panels)
        report.check(
            version,
            "(iv) after reload exactly one snugboard panel, same registration",
            summary_after == summary,
            json.dumps(summary_after),
        )
        seen = browser_check(inst, owner, scratch / f"screenshot-{version}-after-reload.png")
        report.check(
            version,
            "(iv) after reload and navigation the panel still shows",
            "Snugboard panel ok" in seen.get("text", ""),
            f"found={seen.get('found')} text={seen.get('text', '')!r} "
            f"pageErrors={len(seen.get('pageErrors', []))}",
        )

        # (v) unload removes the panel, re-enable brings it back
        ws.call("config_entries/disable", entry_id=entry_id, disabled_by="user")
        panels = wait_for_panel(ws, present=False)
        report.check(version, "(v) disabling the entry removes the panel", PANEL not in panels)
        ws.call("config_entries/disable", entry_id=entry_id, disabled_by=None)
        panels = wait_for_panel(ws, present=True)
        report.check(version, "(v) re-enabling the entry registers the panel again", panel_summary(panels) is not None)

        # (vi) a non-admin user can open the panel (require_admin is False)
        user_id = h.create_non_admin_user(ws)
        guest = h.login(inst, h.GUEST_USERNAME, h.GUEST_PASSWORD)
        guest_ws = inst.ws(guest.access_token)
        try:
            guest_panels = guest_ws.call("get_panels")
        finally:
            guest_ws.close()
        report.check(
            version,
            "(vi) non-admin user sees the panel",
            PANEL in guest_panels,
            f"user {user_id}",
        )

        # Log lines at WARNING or above that mention snugboard
        # HA logs a WARNING for every custom integration ("has not been tested"),
        # so only ERROR, CRITICAL and an overwritten panel count as failures.
        log_lines = snugboard_log_lines(inst)
        bad_lines = [
            line
            for line in log_lines
            if re.search(r"\b(ERROR|CRITICAL)\b", line) or "overwriting panel" in line.lower()
        ]
        report.check(version, "no ERROR, CRITICAL or 'Overwriting panel' log line mentions snugboard", not bad_lines)
        for line in log_lines:
            print(f"[{version}] LOG {line}", flush=True)
    except (h.HarnessError, subprocess.SubprocessError, OSError, KeyError, ValueError) as err:
        report.check(version, "run completes without error", False, f"{type(err).__name__}: {err}")
        if inst is not None:
            for line in snugboard_log_lines(inst):
                print(f"[{version}] LOG {line}", flush=True)
    finally:
        if ws is not None:
            ws.close()
        if inst is not None:
            inst.stop()
            report.check(version, "container and config dir removed", True, inst.name)


def snugboard_log_lines(inst: h.HaInstance) -> list[str]:
    """Return container log lines at WARNING or above that mention snugboard."""
    return [
        line
        for line in inst.logs().splitlines()
        if WARNING_LINE.search(line) and "snugboard" in line.lower()
    ]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--scratch", required=True, type=Path, help="scratch folder for disposable config and screenshots")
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
