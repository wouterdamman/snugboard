"""Proof 0.1.2: panel in daily use. Default page per user, sidebar and kiosk on a
wall tablet, simulated companion-app bridge, safe area, and phone values.

Run from the repository root, with a scratch folder for disposable config and
screenshots:

    python3.14 -I proof/0.1.2/run.py --scratch <scratch dir>

For each Home Assistant version it takes the container lock (mkdir of a folder,
see --lock), starts one disposable container named snugboard-01-<version>, runs
the scenarios, removes the container and releases the lock in a finally block.
The raw observations go to <scratch>/results-<version>.json. RESULTS.md is
written by hand from those observations.

Uses invented data only and binds to 127.0.0.1.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "harness"))

import ha_harness as h  # noqa: E402

VERSIONS = ["2026.11.0", "2026.12.3"]
PANEL = "snugboard"
DOMAIN = "snugboard"
DEFAULT_LOCK = "/private/tmp/claude-501/s/824179737377/scratchpad/lead-0.1/container.lock"
WALL = {"width": 1280, "height": 800}
PHONE = {"width": 390, "height": 844}
LOCK_WAIT_S = 20 * 60


def acquire_lock(lock: Path) -> None:
    """mkdir is atomic: retry every 30 s for up to 20 minutes."""
    deadline = time.monotonic() + LOCK_WAIT_S
    while True:
        try:
            lock.mkdir()
            return
        except FileExistsError:
            if time.monotonic() > deadline:
                raise h.HarnessError(f"container lock {lock} still held after 20 minutes")
            time.sleep(30)


def release_lock(lock: Path) -> None:
    try:
        lock.rmdir()
    except FileNotFoundError:
        pass


def browser(payload: dict) -> dict:
    """Run one scenario in daily-check.mjs and return its JSON answer."""
    completed = subprocess.run(
        ["node", str(HERE / "daily-check.mjs"), json.dumps(payload)],
        capture_output=True,
        text=True,
        timeout=600,
        check=False,
    )
    lines = [line for line in completed.stdout.splitlines() if line.startswith("{")]
    if completed.returncode != 0 or not lines:
        return {"error": (completed.stderr or completed.stdout).strip()[-400:]}
    return json.loads(lines[-1])


def tokens_json(inst: h.HaInstance, session: h.Session) -> str:
    """The value stored in localStorage hassTokens (same shape as proof 0.1.1)."""
    return json.dumps(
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


def get_panel_summary(ws: h.WsClient) -> dict | None:
    panel = ws.call("get_panels").get(PANEL)
    if panel is None:
        return None
    custom = (panel.get("config") or {}).get("_panel_custom") or {}
    return {
        "component_name": panel.get("component_name"),
        "webcomponent": custom.get("name"),
        "handle_safe_area": custom.get("handle_safe_area"),
        "require_admin": panel.get("require_admin"),
    }


def run_version(version: str, scratch: Path, results: dict) -> None:
    inst: h.HaInstance | None = None
    ws = guest_ws = None
    shots = scratch / "shots"
    shots.mkdir(parents=True, exist_ok=True)
    try:
        inst = h.start_ha(version, scratch)
        owner = h.onboard(inst)
        ws = inst.ws(owner.access_token)
        entry_id = inst.add_integration(owner.access_token, DOMAIN)
        for _ in range(60):
            if PANEL in ws.call("get_panels"):
                break
            time.sleep(1)
        h.create_non_admin_user(ws)
        guest = h.login(inst, h.GUEST_USERNAME, h.GUEST_PASSWORD)
        guest_ws = inst.ws(guest.access_token)
        owner_tok = tokens_json(inst, owner)
        guest_tok = tokens_json(inst, guest)
        url = inst.base_url + "/"
        panel_url = inst.base_url + "/" + PANEL
        r: dict = {"version": version, "entry_id": entry_id}
        r["panel_summary_admin"] = get_panel_summary(ws)
        r["panel_summary_guest"] = get_panel_summary(guest_ws)

        def go(name: str, **kw) -> None:
            kw.setdefault("viewport", WALL)
            kw.setdefault("settleMs", 9000)
            kw.setdefault("screenshot", str(shots / f"{version}-{name}.png"))
            results_key = name
            r[results_key] = browser({"url": kw.pop("url"), **kw})
            print(f"[{version}] {name}: {json.dumps(r[results_key])[:300]}", flush=True)

        # Item 1: default page. Precedence is tested with the owner (admin), who can
        # see the built-in "profile" and "config" panels without extra integrations.
        go("1a-owner-root-baseline", url=url, tokens=owner_tok)
        go("1b-guest-root-baseline", url=url, tokens=guest_tok)
        go("1c-guest-localstorage-snugboard", url=url, tokens=guest_tok,
           localStorage={"defaultPanel": json.dumps(PANEL)})
        guest_ws.call("frontend/set_user_data", key="core", value={"default_panel": PANEL})
        go("1d-guest-user-data-snugboard", url=url, tokens=guest_tok)
        guest_ws.call("frontend/set_user_data", key="core", value={})
        ws.call("frontend/set_system_data", key="core", value={"default_panel": PANEL})
        go("1e-owner-system-snugboard", url=url, tokens=owner_tok)
        go("1f-guest-system-snugboard", url=url, tokens=guest_tok)
        ws.call("frontend/set_user_data", key="core", value={"default_panel": "profile"})
        go("1g-owner-user-profile-system-snugboard-ls-config", url=url, tokens=owner_tok,
           localStorage={"defaultPanel": json.dumps("config")})
        ws.call("frontend/set_user_data", key="core", value={})
        go("1h-owner-system-snugboard-ls-config", url=url, tokens=owner_tok,
           localStorage={"defaultPanel": json.dumps("config")})
        ws.call("frontend/set_system_data", key="core", value={})
        go("1i-owner-no-system-ls-config", url=url, tokens=owner_tok,
           localStorage={"defaultPanel": json.dumps("config")})
        r["system_data_after_clear_admin"] = ws.call("frontend/get_system_data", key="core")
        r["user_data_after_clear_owner"] = ws.call("frontend/get_user_data", key="core")

        # Item 2: sidebar on a wall tablet
        go("2a-guest-dockedsidebar-always-hidden", url=panel_url, tokens=guest_tok,
           localStorage={"dockedSidebar": json.dumps("always_hidden")}, dispatchToggle=True)
        go("2b-owner-dockedsidebar-always-hidden", url=panel_url, tokens=owner_tok,
           localStorage={"dockedSidebar": json.dumps("always_hidden")})
        go("2c-guest-no-setting", url=panel_url, tokens=guest_tok)
        go("2d-guest-kiosk-query", url=panel_url + "?kiosk", tokens=guest_tok,
           navigateAfter="/profile", screenshotAfter=str(shots / f"{version}-2d-after-leaving.png"))
        go("2e-guest-kiosk-reload-reset", url=panel_url, tokens=guest_tok)

        # Item 3: simulated companion app bridge (NOT a real app)
        go("3a-guest-simulated-app-hassidebar-true", url=panel_url, tokens=guest_tok,
           externalStub={"token": guest.access_token})

        # Item 5: phone viewport
        go("5a-guest-phone-390x844", url=panel_url, tokens=guest_tok, viewport=PHONE,
           screenshot=str(shots / f"{version}-5a-phone.png"))

        (scratch / f"results-{version}.json").write_text(json.dumps(r, indent=2, default=str))
        print(f"[{version}] saved results-{version}.json", flush=True)
    finally:
        if guest_ws is not None:
            guest_ws.close()
        if ws is not None:
            ws.close()
        if inst is not None:
            inst.stop()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--scratch", required=True, type=Path)
    parser.add_argument("--lock", type=Path, default=Path(DEFAULT_LOCK))
    parser.add_argument("--versions", nargs="*", default=VERSIONS)
    args = parser.parse_args()
    scratch: Path = args.scratch
    scratch.mkdir(parents=True, exist_ok=True)
    results: dict = {}
    for version in args.versions:
        acquire_lock(args.lock)
        try:
            run_version(version, scratch, results)
        finally:
            release_lock(args.lock)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
