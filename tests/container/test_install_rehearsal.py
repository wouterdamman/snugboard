"""Rehearsal of the install route (0.7.2) in a throwaway Home Assistant.

Runs only with --rehearsal (own container, own job). The config folder starts with a storage
dashboard with cards, a second dashboard, a resource, a second user and one Home Assistant
setting, all invented. Then: install A with scripts/install-private.py, restart, add the
integration, save settings, upgrade to B, restart, roll back to A, restart, delete the entry,
remove with the script, restart. After every step the existing dashboards, resources, users and
the setting must be the same as before, through the API and through the files in .storage.

The test does not stop at the first problem: it records every failed check, prints the
container log and the state at the end, and fails once with the whole list, so one run shows
everything.

Packages: SNUGBOARD_PKG_A / SNUGBOARD_PKG_B (paths) and SNUGBOARD_PKG_A_SHA / SNUGBOARD_PKG_B_SHA,
made by scripts/build-rehearsal-packages.sh.
"""

from __future__ import annotations

import contextlib
import copy
import os
import shutil
import subprocess
import sys
import tempfile
import traceback
import zipfile
from collections.abc import Callable
from pathlib import Path
from typing import Any

import ha_harness as h
import pytest
import rehearsal_lib as lib

REPO = Path(__file__).resolve().parents[2]
SCRIPT = REPO / "scripts" / "install-private.py"
DOMAIN = "snugboard"
SETTINGS = DOMAIN + "/settings/"
ENTRIES = ("snugboard-panel.js", "snugboard-start.js")
HOUSE = {"theme": "grey"}
OWNER_LAYER = {"theme": "black"}
GUEST_LAYER = {"theme": "white", "text_scale": 120}
LANGUAGE = "nl"
DASHBOARD_URL = "invented-wall"
INVENTED_RESOURCE = "/local/invented-card.js"
CARDS = {
    "title": "Invented",
    "views": [
        {
            "title": "Home",
            "cards": [
                {"type": "markdown", "content": "Invented card one"},
                {"type": "button", "name": "Invented button", "tap_action": {"action": "none"}},
            ],
        }
    ],
}
WALL = {"views": [{"title": "Wall", "cards": [{"type": "markdown", "content": "Invented wall"}]}]}


class Report:
    """Collects every failed check, so that one run shows all of them."""

    def __init__(self) -> None:
        self.failures: list[str] = []
        self.crashed = False

    def say(self, text: str) -> None:
        print(f"[rehearsal] {text}", flush=True)

    def check(self, label: str, ok: bool, detail: str = "") -> None:
        if ok:
            self.say(f"ok      {label}")
        else:
            self.say(f"FAILED  {label} {detail}")
            self.failures.append(f"{label} {detail}".strip())

    def step(self, label: str, action: Callable[[], None]) -> None:
        if self.crashed:
            self.say(f"SKIPPED {label} (an earlier step crashed, what follows would only wait)")
            return
        self.say(f"--- {label}")
        try:
            action()
        except BaseException as err:  # a crash in one step must not hide the later ones
            if isinstance(err, KeyboardInterrupt):
                raise
            self.say(f"CRASHED {label}: {err!r}")
            traceback.print_exc()
            self.failures.append(f"{label} crashed: {err!r}")
            self.crashed = True


def package(which: str) -> tuple[Path, str]:
    path = os.environ.get(f"SNUGBOARD_PKG_{which}")
    digest = os.environ.get(f"SNUGBOARD_PKG_{which}_SHA")
    if not path or not digest:
        pytest.fail(
            "the rehearsal needs two packages: run scripts/build-rehearsal-packages.sh <folder> "
            "and set SNUGBOARD_PKG_A, SNUGBOARD_PKG_A_SHA, SNUGBOARD_PKG_B, SNUGBOARD_PKG_B_SHA"
        )
    return Path(path), digest


def package_info(path: Path) -> tuple[str, list[bytes]]:
    """The version in the package's manifest, and its panel and start file."""
    import json

    with zipfile.ZipFile(path) as archive:
        version = str(json.loads(archive.read("manifest.json"))["version"])
        return version, [archive.read(f"frontend/{name}") for name in ENTRIES]


def run_script(*argv: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-I", str(SCRIPT), *argv], capture_output=True, text=True, check=False
    )


class Rehearsal:
    def __init__(self, inst: h.HaInstance, report: Report) -> None:
        self.inst = inst
        self.report = report
        self.config = inst.config_dir
        self.token = ""
        self.ws: h.WsClient | None = None
        self.log_mark = 0
        self.entry_id = ""

    # -- connection --

    def connect(self) -> h.WsClient:
        """Log in as the owner again and wait until Home Assistant has fully started."""
        if self.ws is not None:
            with contextlib.suppress(OSError):
                self.ws.close()
            self.ws = None

        def ready() -> h.WsClient | None:
            session = h.login(self.inst, h.OWNER_USERNAME, h.OWNER_PASSWORD)
            config = self.inst.rest("GET", "/api/config", token=session.access_token)
            if not lib.fully_started(config):
                return None
            self.token = session.access_token
            return self.inst.ws(session.access_token)

        self.ws = h.wait_for(ready, timeout=240, interval=3, what="Home Assistant after a restart")
        return self.ws

    def wsc(self) -> h.WsClient:
        assert self.ws is not None
        return self.ws

    def wait_for_integration(self) -> None:
        h.wait_for(
            lambda: self.wsc().send({"type": SETTINGS + "get"}).get("success"),
            timeout=120,
            interval=1,
            what="the Snugboard commands",
        )

    def restart(self) -> None:
        # The first start, too, must be complete before the container is stopped.
        h.wait_for(
            lambda: lib.fully_started(self.inst.rest("GET", "/api/config", token=self.token)),
            timeout=240,
            interval=1,
            what="the end of the start",
        )
        before = len(self.inst.logs())
        self.inst.restart()
        self.connect()
        self.log_mark = before

    def new_log(self) -> str:
        return self.inst.logs()[self.log_mark :]

    # -- planting and capturing the state that must not change --

    def plant(self) -> None:
        ws = self.wsc()
        h.create_non_admin_user(ws)
        ws.call("lovelace/config/save", config=CARDS)
        ws.call(
            "lovelace/dashboards/create",
            url_path=DASHBOARD_URL,
            title="Invented wall",
            icon="mdi:tablet",
            show_in_sidebar=True,
            require_admin=False,
        )
        ws.call("lovelace/config/save", url_path=DASHBOARD_URL, config=WALL)
        ws.call("lovelace/resources/create", res_type="module", url=INVENTED_RESOURCE)
        ws.call("config/core/update", language=LANGUAGE)

    def capture(self) -> dict[str, Any]:
        """What must not change, as the API shows it and as .storage holds it."""
        ws = self.wsc()
        users = ws.call("config/auth/list")
        api = {
            "dashboard_default": ws.call("lovelace/config", force=False),
            "dashboard_wall": ws.call("lovelace/config", url_path=DASHBOARD_URL, force=False),
            "dashboards": sorted(
                ws.call("lovelace/dashboards/list"), key=lambda d: str(d.get("url_path"))
            ),
            "resources": sorted(ws.call("lovelace/resources"), key=lambda r: str(r.get("url"))),
            "users": sorted(
                (
                    {
                        k: u.get(k)
                        for k in ("id", "name", "username", "group_ids", "is_owner", "is_active")
                    }
                    for u in users
                ),
                key=lambda u: str(u["id"]),
            ),
            "language": self.inst.rest("GET", "/api/config", token=self.token)["language"],
        }
        files: dict[str, Any] = {}
        for name in sorted(self.inst.list_storage()):
            if name.startswith(lib.DASHBOARD_FILE_PREFIXES):
                files[name] = self.inst.read_storage(name)
        auth = self.inst.read_storage("auth")
        provider = self.inst.read_storage("auth_provider.homeassistant")
        core = self.inst.read_storage("core.config")
        if auth and provider and core:
            files["users"] = lib.users_from_auth_file(auth)
            files["usernames"] = lib.usernames_from_provider_file(provider)
            files["language"] = lib.language_from_core_config(core)
        return {"api": api, "files": files}

    def baseline(self) -> dict[str, Any]:
        """The state after planting. Home Assistant saves some files a moment later, so wait."""

        def complete() -> dict[str, Any] | None:
            state = self.capture()
            files = state["files"]
            wanted = ("lovelace", "lovelace_resources", "lovelace_dashboards")
            if not all(name in files for name in wanted):
                return None
            if "users" not in files or len(files["users"]) < 2:
                return None
            if files.get("language") != LANGUAGE:
                return None
            if not any(n.startswith("lovelace.") for n in files):
                return None
            return state

        return h.wait_for(complete, timeout=60, interval=2, what="the planted state in .storage")

    # -- checks --

    def same_state(self, label: str, baseline: dict[str, Any]) -> None:
        try:
            now = self.capture()
        except BaseException as err:
            self.report.check(
                f"{label}: existing dashboards, resources, users unchanged",
                False,
                f"(could not read the state: {err!r})",
            )
            return
        problems = lib.diff_states(baseline, now)
        self.report.check(
            f"{label}: existing dashboards, resources, users and setting unchanged",
            not problems,
            f"differences: {problems}",
        )

    def log_clean(self, label: str, strict: bool) -> None:
        problems = lib.log_problems(self.new_log(), strict=strict)
        self.report.check(
            f"{label}: no problem about snugboard in the new log lines",
            not problems,
            "lines: " + " | ".join(problems[:10]),
        )

    def panel_listed(self) -> bool:
        return DOMAIN in self.wsc().call("get_panels")

    def addresses(self) -> list[str]:
        """Where a browser that opens the page now loads the panel and the start file from."""
        panel = self.wsc().call("get_panels")[DOMAIN]["config"]["_panel_custom"]
        return [panel["module_url"], panel["js_url"]]

    def served(self, addresses: list[str]) -> list[bytes | None]:
        """What a browser gets there and may keep. None for what is not there."""
        found: list[bytes | None] = []
        for address in addresses:
            status, headers, body = h.fetch(self.inst.base_url + address)
            kept = "max-age" in headers.get("Cache-Control", "")
            assert kept == (status == 200), f"{address}: {status}, {headers}"
            found.append(body if status == 200 else None)
        return found

    def manifest_version(self) -> str:
        answer = self.wsc().call("manifest/get", integration=DOMAIN)
        manifest = answer.get("manifest", answer)
        return str(manifest["version"])

    def layers(self, ws: h.WsClient) -> dict[str, Any]:
        return dict(ws.call(SETTINGS + "get"))

    def settings_kept(self, label: str) -> None:
        owner = self.layers(self.wsc())
        guest_session = h.login(self.inst, h.GUEST_USERNAME, h.GUEST_PASSWORD)
        guest_ws = self.inst.ws(guest_session.access_token)
        try:
            guest = self.layers(guest_ws)
        finally:
            guest_ws.close()
        self.report.check(f"{label}: house settings kept", owner.get("house") == HOUSE, f"{owner}")
        self.report.check(
            f"{label}: owner's own settings kept", owner.get("user") == OWNER_LAYER, f"{owner}"
        )
        self.report.check(
            f"{label}: second user's settings kept", guest.get("user") == GUEST_LAYER, f"{guest}"
        )

    def script(self, label: str, *argv: str) -> None:
        done = run_script(*argv, "--config", str(self.config))
        self.report.say(f"script {argv[0]} -> exit {done.returncode}")
        self.report.say(done.stdout.strip())
        if done.stderr.strip():
            self.report.say(done.stderr.strip())
        self.report.check(f"{label}: script exit 0", done.returncode == 0, done.stderr)

    def script_install(self, label: str, pkg: tuple[Path, str]) -> None:
        self.script(label, "install", str(pkg[0]), "--sha256", pkg[1])


def test_install_route_in_a_throwaway_home_assistant(request: pytest.FixtureRequest) -> None:
    version = request.config.getoption("--ha-version")
    if not version or not request.config.getoption("--rehearsal"):
        pytest.skip("needs --ha-version and --rehearsal")
    pkg_a = package("A")
    pkg_b = package("B")
    version_a, bundle_a = package_info(pkg_a[0])
    version_b, bundle_b = package_info(pkg_b[0])
    assert version_a != version_b
    assert all(a != b for a, b in zip(bundle_a, bundle_b, strict=True))

    report = Report()
    r: Rehearsal | None = None
    scratch = tempfile.mkdtemp(prefix="snugboard-rehearsal-")
    inst: h.HaInstance | None = None
    try:
        # No bytecode files: Home Assistant runs as root, this test (and the script) does not, and a
        # root-owned __pycache__ could not be deleted by the script. A real home may differ; the
        # script then says which file to delete (see permission_hint).
        inst = h.start_ha(
            version,
            Path(scratch),
            mount_component=False,
            extra_env=("PYTHONDONTWRITEBYTECODE=1",),
        )
        owner = h.onboard(inst)
        r = Rehearsal(inst, report)
        r.token = owner.access_token
        r.ws = inst.ws(owner.access_token)
        # The first start already ran: nothing of Snugboard is in the config folder yet.
        report.check(
            "start: no custom_components/snugboard yet",
            not (r.config / "custom_components" / DOMAIN).exists(),
        )
        r.plant()
        base = r.baseline()
        report.say(f"planted state: {sorted(base['files'])}")

        # Home Assistant moves some of its own files at a restart (for example the default
        # dashboard to another file name). It moves the cards at once, but saves the list that names
        # the new dashboard 10 seconds later. A restart in between that is not a clean stop loses
        # the list, and then the default dashboard is gone for good (config_not_found). So wait
        # for a complete start and for that list. Restart without Snugboard until the state is
        # stable, and use that as the baseline, so that only what Snugboard does can show up later.
        def settle() -> dict[str, Any]:
            nonlocal base
            for round_ in range(1, 4):
                r.restart()
                h.wait_for(
                    lambda: lib.dashboards_saved(
                        r.wsc().call("lovelace/dashboards/list"),
                        r.inst.read_storage("lovelace_dashboards"),
                    ),
                    timeout=60,
                    interval=1,
                    what="the list of dashboards in .storage",
                )
                now = r.capture()
                problems = lib.diff_states(base, now)
                report.say(
                    f"control restart {round_} without Snugboard, Home Assistant's own changes: "
                    f"{problems}"
                )
                base = now
                if not problems:
                    return base
            report.check("control restarts: the state becomes stable", False, "still changing")
            return base

        base = settle()
        report.check(
            "planted state has cards, resource, two users and the setting",
            len(base["api"]["dashboard_default"]["views"][0]["cards"]) == 2
            and len(base["api"]["resources"]) == 1
            and len(base["api"]["users"]) >= 2
            and base["api"]["language"] == LANGUAGE,
        )

        # The comparison itself must be able to fail: plant a change, see it, undo it.
        def planted_changes() -> None:
            ws = r.wsc()
            changed_cards: Any = copy.deepcopy(CARDS)
            changed_cards["views"][0]["cards"][0]["content"] = "PLANTED CHANGE"
            ws.call("lovelace/config/save", config=changed_cards)

            def card_change_seen() -> list[str] | None:
                found = lib.diff_states(base, r.capture())
                both = any("dashboard_default" in p for p in found) and any(
                    p.startswith("files.lovelace") for p in found
                )
                return found if both else None

            try:
                problems = h.wait_for(card_change_seen, timeout=20, interval=1, what="card change")
            except h.HarnessError as err:
                problems = [str(err)]
            report.check(
                "planted card change is detected by the comparison (API and file)",
                any("dashboard_default" in p for p in problems),
                f"{problems}",
            )
            ws.call("lovelace/config/save", config=CARDS)
            users = ws.call("config/auth/list")
            second = next(u for u in users if u["username"] == h.GUEST_USERNAME)
            ws.call("config/auth/update", user_id=second["id"], name="PLANTED NAME")
            problems = lib.diff_states(base, r.capture())
            report.check(
                "planted user change is detected by the comparison",
                any("users" in p for p in problems),
                f"{problems}",
            )
            ws.call("config/auth/update", user_id=second["id"], name=h.GUEST_NAME)
            # Home Assistant saves the users file a moment later.
            h.wait_for(
                lambda: not lib.diff_states(base, r.capture()),
                timeout=30,
                interval=1,
                what="the state to return to the baseline",
            )

        report.step("the comparison can fail", planted_changes)
        report.step(
            "state is back to the baseline after the planted changes",
            lambda: r.same_state("after planted changes", base),
        )

        def install_a() -> None:
            r.script_install("install A", pkg_a)
            report.check(
                "install A: files are in custom_components/snugboard",
                (r.config / "custom_components" / DOMAIN / "manifest.json").is_file(),
            )
            r.restart()
            r.log_clean("restart with A, not yet added", strict=False)
            r.same_state("install A and restart", base)

        report.step("install A with the script, restart", install_a)

        # The addresses of A: a browser may keep for a month what it gets there.
        old: list[str] = []

        def add_integration() -> None:
            r.entry_id = r.inst.add_integration(r.token, DOMAIN)
            r.wait_for_integration()
            ws = r.wsc()
            report.check("add integration: panel is listed", r.panel_listed())
            report.check("add integration: version A is running", r.manifest_version() == version_a)
            report.check(
                "add integration: the bundle is served without a token and is A's",
                r.served(r.addresses()) == bundle_a,
            )
            old.extend(r.addresses())
            assert h.save_settings(ws, "house", HOUSE)["success"]
            assert h.save_settings(ws, "user", OWNER_LAYER)["success"]
            guest_session = h.login(r.inst, h.GUEST_USERNAME, h.GUEST_PASSWORD)
            guest_ws = r.inst.ws(guest_session.access_token)
            try:
                assert h.save_settings(guest_ws, "user", GUEST_LAYER)["success"]
                report.check(
                    "add integration: the second user sees the panel",
                    DOMAIN in guest_ws.call("get_panels"),
                )
            finally:
                guest_ws.close()
            r.settings_kept("add integration")
            r.same_state("add integration", base)

        report.step("add the integration, save house and user settings", add_integration)

        def upgrade() -> None:
            r.script_install("upgrade to B", pkg_b)
            report.check(
                "upgrade, before the restart: the address of A still gives A",
                r.addresses() == old and r.served(old) == bundle_a,
            )
            r.restart()
            r.wait_for_integration()
            report.check("upgrade: version B is running", r.manifest_version() == version_b)
            report.check("upgrade: what is served is B's", r.served(r.addresses()) == bundle_b)
            report.check(
                "upgrade: both files have another address",
                not set(old) & set(r.addresses()),
            )
            report.check(
                "upgrade: the address of A is gone, and nobody keeps that",
                r.served(old) == [None, None],
            )
            report.check("upgrade: panel is listed", r.panel_listed())
            r.settings_kept("upgrade")
            r.log_clean("restart with B", strict=False)
            r.same_state("upgrade to B and restart", base)

        report.step("upgrade to B with the script, restart", upgrade)

        def rollback() -> None:
            newer = r.addresses()
            r.script("roll back to A", "rollback")
            report.check(
                "rollback, before the restart: the address of B still gives B",
                r.served(newer) == bundle_b,
            )
            r.restart()
            r.wait_for_integration()
            report.check("rollback: version A is running", r.manifest_version() == version_a)
            report.check(
                "rollback: the address of A is back, and gives A",
                r.addresses() == old and r.served(old) == bundle_a,
            )
            report.check("rollback: panel is listed", r.panel_listed())
            r.settings_kept("rollback")
            r.log_clean("restart after rollback", strict=False)
            r.same_state("rollback and restart", base)

        report.step("roll back to A with the script, restart", rollback)

        def remove() -> None:
            deleted = r.inst.rest(
                "DELETE", f"/api/config/config_entries/entry/{r.entry_id}", token=r.token
            )
            report.say(f"delete entry -> {deleted}")
            h.wait_for(lambda: not r.panel_listed(), timeout=60, interval=1, what="the panel to go")
            report.check("delete entry: the panel is gone", not r.panel_listed())
            r.same_state("delete entry", base)
            r.script("remove", "remove")
            report.check(
                "remove: custom_components/snugboard and snugboard-install are gone",
                not (r.config / "custom_components" / DOMAIN).exists()
                and not (r.config / "snugboard-install").exists(),
            )
            r.restart()
            report.check("after remove: the panel is gone", not r.panel_listed())
            report.check(
                "after remove: the bundle is no longer served",
                r.served(old) == [None, None],
            )
            r.log_clean("restart after remove", strict=True)
            r.same_state("remove and restart", base)

        report.step("delete the entry, remove with the script, restart", remove)
    finally:
        if inst is not None:
            if report.failures:
                print("\n===== Home Assistant log (last 300 lines) =====")
                print("\n".join(inst.logs().splitlines()[-300:]))
                print("===== .storage =====")
                print(inst.list_storage())
                print("===== config folder =====")
                for path in sorted(inst.config_dir.rglob("*")):
                    if "__pycache__" not in path.parts and "custom_components" in path.parts:
                        print(path.relative_to(inst.config_dir))
            if r is not None and r.ws is not None:
                with contextlib.suppress(OSError):
                    r.ws.close()
            inst.stop()
        shutil.rmtree(scratch, ignore_errors=True)
    assert not report.failures, "\n".join(["rehearsal failed:", *report.failures])
