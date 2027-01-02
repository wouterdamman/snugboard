"""The settings against the real classes of Home Assistant, without a server or a browser.

Runs inside the container with its own Python: `python settings_cases.py <folder with
custom_components>`. Every case has a Home Assistant of its own on a new folder. The panel and the
web server are replaced, everything else is real: the store, the users, the actions, the issues and
the WebSocket commands. Names of cases say which finding or threat they are about. Invented data.
"""

from __future__ import annotations

import asyncio
import json
import logging
import sys
import tempfile
import time
import unittest
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, sys.argv.pop(1))

from homeassistant import loader
from homeassistant.auth import auth_manager_from_config
from homeassistant.bootstrap import async_load_base_functionality
from homeassistant.components import frontend, panel_custom, websocket_api
from homeassistant.components.websocket_api.connection import ActiveConnection
from homeassistant.config_entries import ConfigEntries
from homeassistant.core import Context, HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import issue_registry as ir

import custom_components.snugboard as snugboard
from custom_components.snugboard import backups, layout, saving, validation
from custom_components.snugboard import store as store_module
from custom_components.snugboard.const import SETTINGS_VERSION as VERSION
from custom_components.snugboard.panel_files import PanelFiles

PREFIX = "snugboard/settings/"
FILE = "snugboard.settings"
CANARY = "canary-attic-9137"


class Client:
    """One WebSocket connection of one user."""

    _ids: Iterator[int] = iter(range(1, 1_000_000))

    def __init__(self, hass: HomeAssistant, user: Any) -> None:
        self.received: list[dict[str, Any]] = []
        self._connection = ActiveConnection(
            logging.getLogger("test.websocket"), hass, self._take, user, None, None
        )

    def _take(self, message: Any) -> None:
        self.received.append(message if isinstance(message, dict) else json.loads(message))

    async def send(self, command: str, **fields: Any) -> dict[str, Any]:
        """The whole answer, a success or an error."""
        number = next(self._ids)
        self._connection.async_handle({"id": number, "type": PREFIX + command, **fields})
        for _ in range(2000):
            for message in self.received:
                if message.get("id") == number and message["type"] == "result":
                    return message
            await asyncio.sleep(0.002)
        raise AssertionError(f"no answer to {command}")

    async def get(self, **fields: Any) -> dict[str, Any]:
        answer = await self.send("get", **fields)
        assert answer["success"], answer
        result: dict[str, Any] = answer["result"]
        return result

    async def save(self, layer: str, settings: Any, **fields: Any) -> dict[str, Any]:
        """Save on top of what is there now."""
        if "base_revision" not in fields:
            fields["base_revision"] = (await self.get())["revisions"][layer]
        return await self.send(f"save_{layer}", settings=settings, **fields)

    async def refused(self, layer: str, settings: Any, **fields: Any) -> dict[str, Any]:
        answer = await self.save(layer, settings, **fields)
        assert not answer["success"], answer
        error: dict[str, Any] = answer["error"]
        return error


def async_fire(hass: HomeAssistant, later: timedelta) -> None:
    """Run every timer that is due `later` from now, as the test helper of Home Assistant does."""
    mock = hass.loop.time() + later.total_seconds()
    for task in list(hass.loop._scheduled):
        if not task.cancelled() and task.when() <= mock:
            with patch("homeassistant.helpers.event.time_tracker_timestamp", return_value=mock):
                task._run()
            task.cancel()


class Case(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        self.folder = Path(tempfile.mkdtemp(prefix="snugboard-inside-"))
        self.storage = self.folder / ".storage"
        self.storage.mkdir()
        self.path = self.storage / FILE
        self.hass = await self._home()
        self.admin_user = await self._user("Admin One", "system-admin")
        self.guest_user = await self._user("Guest Two", "system-users")
        self.admin = Client(self.hass, self.admin_user)
        self.guest = Client(self.hass, self.guest_user)

    async def asyncTearDown(self) -> None:
        await self.hass.async_stop(force=True)

    async def _home(self) -> HomeAssistant:
        hass = HomeAssistant(str(self.folder))
        loader.async_setup(hass)
        hass.config_entries = ConfigEntries(hass, {})
        assert await async_load_base_functionality(hass)
        hass.auth = await auth_manager_from_config(hass, [], [])
        hass.http = SimpleNamespace(register_view=MagicMock())
        hass.data.setdefault(websocket_api.DOMAIN, {})
        await self.start(hass)
        return hass

    async def _user(self, name: str, group: str) -> Any:
        return await self.hass.auth.async_create_user(name, group_ids=[group])

    async def start(self, hass: HomeAssistant | None = None) -> dict[str, Any]:
        """Set the integration up. Returns what it gave to the registration of the panel."""
        entry = MagicMock()
        self.on_unload: list[Any] = []
        entry.async_on_unload = self.on_unload.append
        register = AsyncMock()
        with (
            patch.object(panel_custom, "async_register_panel", register),
            patch.object(frontend, "async_panel_exists", return_value=False),
            patch.object(
                snugboard, "read_panel_files", return_value=PanelFiles("0" * 12, {"a.js": b"1"})
            ),
        ):
            assert await snugboard.async_setup_entry(hass or self.hass, entry)
        self.panel_config: dict[str, Any] = register.call_args.kwargs["config"]
        return self.panel_config

    async def stop(self) -> None:
        with patch.object(frontend, "async_remove_panel"):
            assert await snugboard.async_unload_entry(self.hass, MagicMock())
        for unload in self.on_unload:
            unload()

    async def reload(self) -> None:
        await self.stop()
        await self.start()

    async def start_with(self, content: str | bytes) -> bytes:
        """Load the integration again with this settings file. Returns its bytes."""
        await self.stop()
        data = content.encode() if isinstance(content, str) else content
        self.path.write_bytes(data)
        await self.start()
        return data

    def fresh_pace(self) -> None:
        self.hass.data["snugboard"].pop("pace", None)

    def disk(self) -> dict[str, Any]:
        data: dict[str, Any] = json.loads(self.path.read_bytes())["data"]
        return data

    def files(self, kind: str) -> list[Path]:
        return sorted(self.storage.glob(f"{FILE}.{kind}.*"))

    def issues(self) -> set[str]:
        return {key[1] for key in ir.async_get(self.hass).issues if key[0] == "snugboard"}

    async def action(self, name: str, data: dict[str, Any], user: Any = None) -> Any:
        return await self.hass.services.async_call(
            "snugboard",
            name,
            data,
            blocking=True,
            context=Context(user_id=user.id if user else None),
            return_response=True,
        )

    async def action_error(self, data: dict[str, Any], user: Any = None) -> str:
        with self.assertRaises(ServiceValidationError) as caught:
            await self.action("save_settings", data, user)
        return str(caught.exception)


class Layers(Case):
    async def test_a_home_without_settings(self) -> None:
        answer = await self.guest.get()
        self.assertEqual((answer["house"], answer["user"], answer["safety"]), ({}, {}, {}))
        self.assertEqual(answer["revisions"], {"house": 0, "user": 0, "safety": 0})
        self.assertIsNone(answer["problem"])
        self.assertFalse(answer["may_save_house"])
        self.assertTrue((await self.admin.get())["may_save_house"])
        self.assertEqual(self.panel_config, {"first": {}})
        self.assertFalse(self.path.exists())
        self.assertEqual(self.issues(), set())

    async def test_every_layer_is_apart_and_survives_a_reload(self) -> None:
        self.assertTrue((await self.admin.save("house", {"theme": "grey"}))["success"])
        self.assertTrue((await self.admin.save("user", {"theme": "white"}))["success"])
        self.assertTrue((await self.guest.save("user", {"theme": "pastel"}))["success"])
        await self.reload()
        for client, own in ((self.admin, "white"), (self.guest, "pastel")):
            answer = await client.get()
            self.assertEqual(answer["house"], {"theme": "grey"})
            self.assertEqual(answer["user"], {"theme": own})

    async def test_reset_is_saving_nothing_and_the_revision_goes_on(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        await self.guest.save("user", {"theme": "white"})
        before = (await self.guest.get())["revisions"]["user"]
        self.assertGreater((await self.guest.save("user", {}))["result"]["revision"], before)
        answer = await self.guest.get()
        self.assertEqual((answer["house"], answer["user"]), ({"theme": "grey"}, {}))

    async def test_everything_that_is_stored_is_used(self) -> None:
        settings = {
            "theme": "grey",
            "rooms": {"hall": {"name": "Entry", "items_order": ["light.a"], "in_use_by": []}},
            "items": {"light.a": {"name": "Lamp", "hidden": True}},
        }
        answer = await self.admin.save("house", settings)
        self.assertEqual(answer["result"]["not_applied"], [])

    async def test_the_first_draw_has_the_order_of_the_house_without_a_new_registration(
        self,
    ) -> None:
        first = self.panel_config["first"]
        rooms = {
            "attic": {"hidden": True},
            "hall": {"hidden": False, "items_order": ["light.a"]},
            "study": {"name": "Den"},
        }
        await self.admin.save("house", {"rooms_order": ["kitchen"], "rooms": rooms})
        self.assertIs(self.panel_config["first"], first)
        # The names of the rooms as well: another name after the first draw would move the page.
        shown = {"attic": {"hidden": True}, "study": {"name": "Den"}}
        self.assertEqual(first, {"rooms_order": ["kitchen"], "rooms": shown})
        await self.reload()
        self.assertIsNot(self.panel_config["first"], first)
        self.assertEqual(self.panel_config["first"], first)
        safety = {"deliberate": ["switch.gate"]}
        self.assertTrue((await self.admin.save("safety", safety))["success"])
        self.assertNotIn("switch.gate", json.dumps(self.panel_config))

    async def test_the_first_draw_has_the_look_of_the_house_and_of_nobody(self) -> None:
        look = {"theme": "white", "accent": "#3b82f6", "text_scale": 120, "reduce_motion": True}
        # The look also goes along when there are too many rooms for the first draw.
        rooms = [f"room_{i}" for i in range(201)]
        await self.admin.save("house", {**look, "rooms_order": rooms})
        await self.guest.save("user", {"theme": "pastel", "high_contrast": True})
        self.assertEqual(self.panel_config["first"], look)
        await self.admin.save("house", {})
        self.assertEqual(self.panel_config["first"], {})

    async def test_t60_the_first_draw_has_the_modules_of_the_house_and_of_nobody(self) -> None:
        row = {"entity": "sensor.dishwasher", "is": ["run"], "title": "Dishes", "always": True}
        modules = {"now": {"on": True, "rows": {"dishes": row}}}
        self.assertTrue((await self.admin.save("house", {"modules": modules}))["success"])
        mine = {"modules": {"greeting": {"on": True, "weather": ["weather.secret"]}}}
        self.assertTrue((await self.guest.save("user", mine))["success"])
        self.assertEqual(self.panel_config["first"], {"modules": modules})
        self.assertNotIn("weather.secret", json.dumps(self.panel_config))
        # Large ones come one question later.
        many = {f"row{i}": {"entity": f"light.lamp_{i}"} for i in range(400)}
        await self.admin.save("house", {"modules": {"now": {"on": True, "rows": many}}})
        self.assertEqual(self.panel_config["first"], {})

    async def test_t58_an_agent_changes_the_modules_and_hears_what_is_wrong(self) -> None:
        def now(row: dict[str, Any]) -> dict[str, Any]:
            return {"modules": {"now": {"on": True, "rows": {"a": row}}}}

        async def check(layer: str, settings: dict[str, Any]) -> dict[str, Any]:
            data = {"layer": layer, "settings": settings}
            result: dict[str, Any] = await self.action("validate_settings", data)
            return result

        self.hass.states.async_set("sensor.dishwasher", "run")
        silent = await check("user", now({"entity": "sensor.dishwasher"}))
        self.assertTrue(silent["valid"])
        self.assertEqual([w["code"] for w in silent["warnings"]], ["never_shows"])
        typed = await check(
            "user", now({"entity": "sensor.dishwasher", "is": ["Run"], "is_not": ["spin"]})
        )
        self.assertTrue(typed["valid"])
        self.assertEqual(
            [(w["path"], w["code"]) for w in typed["warnings"]],
            [
                ("/modules/now/rows/a/is/0", "state_differs"),
                ("/modules/now/rows/a/is_not/0", "state_not_listed"),
            ],
        )
        self.assertIn("Now it says run.", typed["warnings"][1]["message"])
        always = await check("user", now({"entity": "sensor.dishwasher", "always": True}))
        self.assertEqual([e["code"] for e in always["errors"]], ["house_only"])
        link = await check(
            "house", now({"entity": "sensor.dishwasher", "open": "http://x.invalid"})
        )
        self.assertEqual([e["code"] for e in link["errors"]], ["not_one_of"])
        good = now({"entity": "sensor.dishwasher", "is": ["run"], "open": "details"})
        base = (await self.guest.get())["revisions"]["user"]
        data = {"layer": "user", "settings": good, "base_revision": base}
        await self.action("save_settings", data, self.guest_user)
        self.assertEqual((await self.guest.get())["user"], good)


HOSTILE = "<img src=x onerror=alert(1)>"


class Exchange(Case):
    """2.7a: a layer in a file and back. T31: a file is hostile. T46: never a safety setting."""

    async def out(self, layer: str = "user", user: Any = None, **options: bool) -> dict[str, Any]:
        data = {"layer": layer, **options}
        answer: dict[str, Any] = await self.action("export_settings", data, user or self.guest_user)
        return answer

    async def refused_file(self, file: Any, layer: str = "user", user: Any = None) -> str:
        data = {"layer": layer, "file": file, "base_revision": 0}
        with self.assertRaises(ServiceValidationError) as caught:
            await self.action("import_settings", data, user or self.guest_user)
        text = str(caught.exception)
        self.assertLess(len(text), 20_000)
        self.assertTrue(text.replace("\n", "").isprintable(), text)
        return text

    async def test_there_and_back_in_another_home(self) -> None:
        settings = {
            "theme": "grey",
            "accent": "#4fb3e8",
            "rooms_order": ["hall"],
            "rooms": {"hall": {"hidden": True, "name": "Entry"}, "attic": {"name": "Loft"}},
        }
        await self.guest.save("user", settings)
        answer = await self.out(names=True)
        self.assertEqual(
            answer,
            {
                "file": {
                    "snugboard_settings": VERSION,
                    "left_out": ["accessibility"],
                    "settings": settings,
                },
                "name_count": 2,
            },
        )
        # Through JSON, as a person would keep it.
        file = json.loads(json.dumps(answer["file"]))
        data = {"layer": "house", "file": file, "base_revision": 0}
        saved = await self.action("import_settings", data, self.admin_user)
        self.assertTrue(saved["saved"])
        read = await self.admin.get()
        self.assertEqual((read["house"], read["revisions"]["house"]), (settings, saved["revision"]))

    async def test_t31_what_does_not_exist_here_is_named(self) -> None:
        settings = {"rooms_order": ["elsewhere"], "items": {"light.elsewhere": {"hidden": True}}}
        file = {"snugboard_settings": VERSION, "settings": settings}
        answer = await self.action(
            "import_settings", {"layer": "user", "file": file}, self.guest_user
        )
        self.assertEqual(
            [(one["path"], one["code"]) for one in answer["warnings"]],
            [
                ("/rooms_order/0", "unknown_area"),
                ("/items/light.elsewhere", "unknown_entity"),
            ],
        )

    async def test_looking_at_a_file_stores_nothing(self) -> None:
        await self.guest.save("user", {"theme": "white"})
        before = self.path.read_bytes()
        file = {"snugboard_settings": VERSION, "settings": {"theme": "grey"}}
        data = {"layer": "user", "file": file}
        answer = await self.action("import_settings", data, self.guest_user)
        self.assertFalse(answer["saved"])
        self.assertEqual(answer["settings"], {"theme": "grey"})
        self.assertEqual(self.path.read_bytes(), before)
        # With the revision that it gave it goes in, and not twice.
        data["base_revision"] = answer["revision"]
        self.assertTrue((await self.action("import_settings", data, self.guest_user))["saved"])
        file["settings"] = {"theme": "black"}
        with self.assertRaisesRegex(ServiceValidationError, "^conflict"):
            await self.action("import_settings", data, self.guest_user)
        self.assertEqual((await self.guest.get())["user"], {"theme": "grey"})

    async def test_t51_accessibility_only_goes_along_when_asked(self) -> None:
        easier = {"text_scale": 160, "high_contrast": True}
        await self.guest.save("user", {"theme": "grey", **easier})
        with_it = await self.out(accessibility=True)
        self.assertEqual(with_it["file"]["settings"], {"theme": "grey", **easier})
        file = (await self.out())["file"]
        self.assertEqual(file["settings"], {"theme": "grey"})
        # A person without such a choice has the same words in the file.
        self.assertEqual(
            (await self.out(user=self.admin_user))["file"]["left_out"], file["left_out"]
        )
        # And an import does not take it away from who needs it.
        await self.guest.save("user", easier)
        revision = (await self.guest.get())["revisions"]["user"]
        data = {"layer": "user", "file": file, "base_revision": revision}
        await self.action("import_settings", data, self.guest_user)
        self.assertEqual((await self.guest.get())["user"], {"theme": "grey", **easier})

    async def test_t31_names_stay_behind_unless_asked(self) -> None:
        settings = {
            "rooms": {"hall": {"hidden": True, "name": CANARY}, "attic": {"name": CANARY}},
            "items": {"light.a": {"name": CANARY}},
        }
        await self.guest.save("user", settings)
        answer = await self.out()
        self.assertNotIn(CANARY, json.dumps(answer))
        self.assertEqual(answer["name_count"], 3)
        self.assertEqual(answer["file"]["settings"], {"rooms": {"hall": {"hidden": True}}})
        revision = (await self.guest.get())["revisions"]["user"]
        data = {"layer": "user", "file": answer["file"], "base_revision": revision}
        await self.action("import_settings", data, self.guest_user)
        self.assertEqual((await self.guest.get())["user"], settings)

    async def test_t46_never_a_safety_setting(self) -> None:
        await self.admin.save("safety", {"deliberate": ["switch.gate"]})
        for user in (self.admin_user, self.guest_user):
            for layer in ("house", "user"):
                answer = await self.out(layer, user, accessibility=True)
                self.assertNotIn("switch.gate", json.dumps(answer))
        weaker: tuple[dict[str, Any], ...] = ({"deliberate": []}, {"silent_after_hours": 168})
        for settings in weaker:
            text = await self.refused_file(
                {"snugboard_settings": VERSION, "settings": settings}, "house", self.admin_user
            )
            self.assertIn("safety setting", text)
        extras: tuple[dict[str, Any], ...] = (
            {"safety": {}},
            {"layer": "safety"},
            {"user_id": self.admin_user.id},
        )
        for extra in extras:
            await self.refused_file(
                {"snugboard_settings": VERSION, "settings": {}, **extra}, "house", self.admin_user
            )
        self.assertEqual((await self.admin.get())["safety"], {"deliberate": ["switch.gate"]})

    async def test_who_may_not(self) -> None:
        file = {"snugboard_settings": VERSION, "settings": {"theme": "grey"}}
        self.assertIn("administrator", await self.refused_file(file, "house"))
        for name, data in (
            ("export_settings", {"layer": "user"}),
            ("import_settings", {"layer": "user", "file": file}),
        ):
            with self.assertRaisesRegex(ServiceValidationError, "^unauthorized"):
                await self.action(name, data)
        # Somebody who is not active any more, with a call that still says who they were.
        await self.hass.auth.async_update_user(self.guest_user, is_active=False)
        for name, data in (
            ("export_settings", {"layer": "user"}),
            ("get_settings", {}),
            ("import_settings", {"layer": "user", "file": file}),
        ):
            with self.assertRaisesRegex(ServiceValidationError, "^unauthorized"):
                await self.action(name, data, self.guest_user)
        await self.hass.auth.async_update_user(self.guest_user, is_active=True)
        for data in ({"layer": "safety"}, {"layer": "user", "user_id": self.admin_user.id}):
            with self.assertRaises(Exception):  # noqa: B017 - the schema of Home Assistant
                await self.action("export_settings", data, self.guest_user)
        # Nobody gets the layer of somebody else, and nothing says whose it was.
        await self.admin.save("user", {"rooms": {"hall": {"name": CANARY}}})
        self.assertNotIn(CANARY, json.dumps(await self.out()))
        self.assertNotIn(self.admin_user.id, json.dumps(await self.out(user=self.admin_user)))

    async def test_t31_hostile_files(self) -> None:
        def deep(levels: int) -> dict[str, Any]:
            out: dict[str, Any] = {}
            for _ in range(levels):
                out = {"rooms": out}
            return out

        inside: tuple[Any, ...] = (
            None,
            [],
            "x" * 100_000,
            deep(500),
            {f"k{i}": 1 for i in range(100_000)},
            {"rooms_order": [f"{i:0200}" for i in range(400)]},
            {"__proto__": {"theme": "grey"}},
            {"constructor": 1},
            {HOSTILE: 1},
            {"x\n/theme: planted": 1},
            {"theme": HOSTILE},
            {"accent": "url(//example.invalid)"},
            {"rooms": {"hall": {"name": "a\u202eb"}}},
            {"rooms": {"hall": {"url": "http://example.invalid"}}},
            {"text_scale": 10**300},
            {"text_scale": float("nan")},
        )
        files: list[Any] = [{"snugboard_settings": VERSION, "settings": one} for one in inside]
        good = {"snugboard_settings": VERSION, "settings": {"theme": "grey"}}
        files += [
            {},
            {"settings": {}},
            {f"k{i}": 1 for i in range(100_000)},
            {**good, "x\ny" * 1000: 1},
            {**good, "url": "http://example.invalid"},
            {**good, "left_out": "names"},
            {**good, "left_out": ["names"] * 1000},
            {**good, "left_out": [[]]},
            {**good, "left_out": [HOSTILE]},
        ]
        files += [
            {**good, "snugboard_settings": version}
            for version in (None, "3", True, 3.0, 0, -1, 2, VERSION + 1, 10**300)
        ]
        for file in files:
            text = await self.refused_file(file)
            self.assertTrue(text.startswith("invalid_settings"), text[:200])
        self.assertFalse(self.path.exists())
        # A name with markup is a name: the pages draw it as text.
        file = {
            "snugboard_settings": VERSION,
            "settings": {"rooms": {"hall": {"name": HOSTILE}}},
        }
        data = {"layer": "user", "file": file, "base_revision": 0}
        self.assertTrue((await self.action("import_settings", data, self.guest_user))["saved"])

    async def test_the_screen_looks_at_a_file_and_stores_nothing(self) -> None:
        await self.guest.save("user", {"text_scale": 150, "rooms": {"hall": {"name": CANARY}}})
        before = self.path.read_bytes()
        for names in (False, True):
            answer = await self.guest.send("export", layer="user", names=names, accessibility=names)
            self.assertTrue(answer["success"], answer)
            self.assertEqual(CANARY in json.dumps(answer["result"]["file"]), names)
            self.assertEqual("text_scale" in answer["result"]["file"]["settings"], names)
        file = {
            "snugboard_settings": VERSION,
            "settings": {"theme": "grey", "rooms_order": ["elsewhere"]},
        }
        answer = await self.guest.send("import", layer="user", text=json.dumps(file, indent=4))
        self.assertTrue(answer["success"], answer)
        result = answer["result"]
        self.assertFalse(result["saved"])
        self.assertEqual(
            result["settings"],
            {
                "theme": "grey",
                "rooms_order": ["elsewhere"],
                "text_scale": 150,
                "rooms": {"hall": {"name": CANARY}},
            },
        )
        self.assertEqual(
            [one["path"] for one in result["warnings"]], ["/rooms_order/0", "/rooms/hall"]
        )
        self.assertEqual(self.path.read_bytes(), before)

    async def test_t31_the_screen_sends_hostile_text(self) -> None:
        def settings(text: str) -> str:
            return f'{{"snugboard_settings": {VERSION}, "settings": {text}}}'

        for text, code in (
            ("", "not_a_file"),
            ("hello", "not_a_file"),
            ("[" * 100_000, "not_a_file"),
            ('{"a":' * 5_000 + "1" + "}" * 5_000, "not_a_file"),
            (settings('{"text_scale": NaN}'), "not_a_file"),
            (settings('{"text_scale": ' + "9" * 5_000 + "}"), "not_a_file"),
            ("x" * (256 * 1024 + 1), "too_large"),
            (settings('{"theme": "\\ud800"}'), "wrong_type"),
            (settings('{"deliberate": []}'), "unknown_key"),
            (f'{{"snugboard_settings": {VERSION + 1}, "settings": {{}}}}', "newer"),
        ):
            answer = await self.admin.send("import", layer="house", text=text)
            self.assertFalse(answer["success"], text[:80])
            error = answer["error"]
            self.assertEqual(error["code"], "invalid_settings")
            self.assertEqual(error["errors"][0]["code"], code, text[:80])
            self.assertLess(len(json.dumps(error)), 20_000)
        self.assertFalse(self.path.exists())

    async def test_t21_the_screen_and_who_may_not(self) -> None:
        text = json.dumps({"snugboard_settings": VERSION, "settings": {"theme": "grey"}})
        answer = await self.guest.send("import", layer="house", text=text)
        self.assertEqual(answer["error"]["code"], "unauthorized")
        for command, fields in (
            ("import", {"layer": "safety", "text": text}),
            ("import", {"layer": "user", "text": text, "user_id": self.admin_user.id}),
            ("import", {"layer": "user", "text": text, "base_revision": 0}),
            ("export", {"layer": "safety", "names": True, "accessibility": True}),
        ):
            answer = await self.admin.send(command, **fields)
            self.assertFalse(answer["success"], (command, fields))
        self.assertFalse(self.path.exists())

    async def test_t24_an_import_logs_who_and_never_what(self) -> None:
        file = {"snugboard_settings": VERSION, "settings": {"rooms": {"hall": {"name": CANARY}}}}
        with self.assertLogs("custom_components.snugboard", "INFO") as logs:
            await self.action(
                "import_settings",
                {"layer": "house", "file": file, "base_revision": 0},
                self.admin_user,
            )
        text = "\n".join(logs.output)
        self.assertIn(self.admin_user.id, text)
        self.assertIn("import", text)
        self.assertNotIn(CANARY, text)

    async def test_every_import_counts_for_the_pace(self) -> None:
        file = {"snugboard_settings": VERSION, "settings": {}}
        texts = []
        for _ in range(12):
            try:
                await self.action(
                    "import_settings",
                    {"layer": "user", "file": file, "base_revision": 0},
                    self.guest_user,
                )
            except ServiceValidationError as error:
                texts.append(str(error))
        self.assertTrue(any(text.startswith("too_fast") for text in texts), texts)

    async def test_what_was_kept_and_the_file_together_can_be_too_large(self) -> None:
        names = {f"room_{i}": {"name": "n"} for i in range(900)}
        await self.guest.save("user", {"rooms": names})
        file = {
            "snugboard_settings": VERSION,
            "left_out": ["names"],
            "settings": {"rooms_order": [f"r{i}" for i in range(900)]},
        }
        self.assertIn("2000", (await self.refused_file(file)).replace(",", ""))


class CheckCommand(Case):
    """2.6a: warnings about ids, and T50: the layer of another user without their access."""

    async def test_an_id_that_does_not_exist_is_a_warning_and_no_error(self) -> None:
        kitchen = ar.async_get(self.hass).async_create("Kitchen").id
        er.async_get(self.hass).async_get_or_create(
            "light", "test", "1", suggested_object_id="registered"
        )
        self.hass.states.async_set("light.only_a_state", "on")
        settings = {
            "rooms_order": [kitchen, "atlantis"],
            "rooms": {
                kitchen: {"extra_items": ["light.registered", "light.gone"]},
                "atl/antis": {"hidden": True},
            },
            "items": {"light.only_a_state": {"hidden": True}, "light.lost": {"hidden": True}},
        }
        action = await self.action("validate_settings", {"layer": "house", "settings": settings})
        command = await self.guest.send("validate", layer="house", settings=settings)
        self.assertEqual(command["result"], action)
        self.assertTrue(action["valid"])
        self.assertEqual(
            [(w["path"], w["code"]) for w in action["warnings"]],
            [
                ("/rooms_order/1", "unknown_area"),
                (f"/rooms/{kitchen}/extra_items/1", "unknown_entity"),
                ("/rooms/atl~1antis", "unknown_area"),
                ("/items/light.lost", "unknown_entity"),
            ],
        )
        self.assertIn("atlantis", action["warnings"][0]["message"])
        # A save is not stopped by it.
        self.assertTrue((await self.admin.save("house", settings))["success"])

    async def test_warnings_are_limited_and_hostile_ids_stay_on_one_line(self) -> None:
        hostile = ["x\nfake: line", "__proto__", "a" * 255]
        settings = {"rooms_order": hostile + [f"room-{i}" for i in range(500)]}
        answer = await self.action("validate_settings", {"layer": "user", "settings": settings})
        self.assertEqual(len(answer["warnings"]), 50)
        for warning in answer["warnings"]:
            self.assertNotIn("\n", warning["message"])
            self.assertLess(len(warning["message"]), 200)
        broken = {"rooms_order": [1, "gone"], "x": 1}
        answer = await self.action("validate_settings", {"layer": "user", "settings": broken})
        self.assertFalse(answer["valid"])
        self.assertEqual([w["path"] for w in answer["warnings"]], ["/rooms_order/1"])

    async def test_t50_an_administrator_writes_the_layer_of_somebody_else(self) -> None:
        guest = self.guest_user.id
        await self.guest.save("user", {"theme": "white"})
        read = await self.action("get_settings", {"user_id": guest}, self.admin_user)
        self.assertEqual(read["user"], {"theme": "white"})
        base = read["revisions"]["user"]
        self.assertTrue(read["may_save_house"])
        data = {
            "layer": "user",
            "user_id": guest,
            "base_revision": base,
            "settings": {"theme": "white", "rooms_order": [CANARY]},
        }
        with self.assertLogs("custom_components.snugboard", "INFO") as logs:
            answer = await self.action("save_settings", data, self.admin_user)
        self.assertGreater(answer["revision"], base)
        self.assertEqual((await self.guest.get())["user"], data["settings"])
        self.assertEqual((await self.admin.get())["user"], {})
        line = "\n".join(logs.output)
        self.assertIn(guest, line)
        self.assertIn(self.admin_user.id, line)
        self.assertNotIn(CANARY, line)
        # An old copy is refused here too.
        self.assertIn("conflict", await self.action_error(data, self.admin_user))

    async def test_t50_nobody_else_can(self) -> None:
        system = await self.hass.auth.async_create_system_user("System", group_ids=["system-admin"])
        gone = await self._user("Gone Three", "system-users")
        await self.hass.auth.async_deactivate_user(gone)
        data = {"layer": "user", "base_revision": 0, "settings": {"theme": "white"}}
        for user, target, code in (
            (self.guest_user, self.admin_user.id, "unauthorized"),
            (self.guest_user, "nobody", "unauthorized"),
            (system, self.guest_user.id, "unauthorized"),
            (None, self.guest_user.id, "unauthorized"),
            (self.admin_user, "nobody", "unknown_user"),
            (self.admin_user, gone.id, "unknown_user"),
            (self.admin_user, system.id, "unknown_user"),
        ):
            with self.subTest(target=target, code=code):
                error = await self.action_error({**data, "user_id": target}, user)
                self.assertTrue(error.startswith(f"{code}: "), error)
                with self.assertRaises(ServiceValidationError) as caught:
                    await self.action("get_settings", {"user_id": target}, user)
                self.assertTrue(str(caught.exception).startswith(f"{code}: "))
        house = {**data, "layer": "house", "user_id": self.guest_user.id}
        self.assertIn("invalid_settings", await self.action_error(house, self.admin_user))
        # Naming yourself is the same as naming nobody.
        await self.action("save_settings", {**data, "user_id": self.guest_user.id}, self.guest_user)
        self.assertEqual((await self.guest.get())["user"], {"theme": "white"})
        # The commands of the panel never take a user.
        answer = await self.admin.send(
            "save_user", settings={}, base_revision=0, user_id=self.guest_user.id
        )
        self.assertEqual(answer["error"]["code"], "invalid_format")


class Following(Case):
    """M5 and L5: the panel asks again, so nothing can go silent and nothing is told to others."""

    async def test_m5_a_reload_does_not_stop_the_changes(self) -> None:
        known = (await self.guest.get())["revisions"]
        await self.reload()
        await self.admin.save("house", {"theme": "grey"})
        answer = await self.guest.get(known=known)
        self.assertEqual(answer["house"], {"theme": "grey"})

    async def test_l5_a_save_of_another_user_is_not_noticed(self) -> None:
        known = (await self.guest.get())["revisions"]
        before = len(self.guest.received)
        await self.admin.save("user", {"theme": "grey"})
        self.assertEqual(len(self.guest.received), before)
        answer = await self.guest.get(known=known)
        self.assertTrue(answer["unchanged"])
        self.assertNotIn("user", answer)

    async def test_while_it_is_loaded_again_the_question_is_refused(self) -> None:
        await self.stop()
        answer = await self.guest.send("get")
        self.assertEqual(answer["error"]["code"], "not_loaded")
        await self.start()

    async def test_the_old_subscription_is_gone(self) -> None:
        self.assertEqual((await self.guest.send("subscribe"))["error"]["code"], "unknown_command")


class WhoMaySave(Case):
    async def test_t21_only_an_active_person(self) -> None:
        system = await self.hass.auth.async_create_system_user(
            "Supervisor", group_ids=["system-admin"]
        )
        gone = await self._user("Gone Three", "system-admin")
        await self.hass.auth.async_remove_user(gone)
        off = await self._user("Off Four", "system-admin")
        await self.hass.auth.async_update_user(off, is_active=False)
        for user, why in ((system, "made for itself"), (gone, "no longer exists"), (off, "active")):
            for layer in ("house", "user"):
                data = {"layer": layer, "settings": {"theme": "grey"}, "base_revision": 0}
                error = await self.action_error(data, user)
                self.assertIn(why, error)
                self.assertTrue(error.startswith("unauthorized: "))
        error = await self.action_error({"layer": "user", "settings": {}, "base_revision": 0})
        self.assertIn("without a user", error)
        for layer in ("house", "user", "safety"):
            for user in (system, off):
                refused = await Client(self.hass, user).refused(layer, {}, base_revision=0)
                self.assertEqual(refused["code"], "unauthorized")
        self.assertFalse(self.path.exists())

    async def test_t19_the_house_and_safety_need_an_administrator(self) -> None:
        for layer in ("house", "safety"):
            self.assertEqual((await self.guest.refused(layer, {}))["code"], "unauthorized")
        data = {"layer": "house", "settings": {}, "base_revision": 0}
        self.assertIn("administrator", await self.action_error(data, self.guest_user))

    async def test_no_action_writes_safety(self) -> None:
        data = {"layer": "safety", "settings": {}, "base_revision": 0}
        with self.assertRaises(Exception) as caught:
            await self.action("save_settings", data, self.admin_user)
        self.assertEqual(type(caught.exception).__name__, "MultipleInvalid")

    async def test_the_action_reads_only_what_the_user_may_see(self) -> None:
        await self.admin.save("user", {"theme": "grey"})
        answer = await self.action("get_settings", {}, self.guest_user)
        self.assertEqual(answer["user"], {})
        with self.assertRaises(ServiceValidationError):
            await self.action("get_settings", {})

    async def test_l2_a_removed_user_leaves_nothing(self) -> None:
        await self.guest.save("user", {"theme": "grey"})
        await self.admin.save("user", {"theme": "white"})
        await self.hass.auth.async_remove_user(self.guest_user)
        await self.hass.async_block_till_done()
        self.assertEqual(list(self.disk()["users"]), [self.admin_user.id])

    async def test_t22_an_unknown_user_is_kept_for_30_days(self) -> None:
        await self.guest.save("user", {"theme": "grey"})
        await self.stop()
        await self.hass.auth.async_remove_user(self.guest_user)
        await self.start()
        section = self.disk()["users"][self.guest_user.id]
        self.assertEqual(section["settings"], {"theme": "grey"})
        self.assertAlmostEqual(section["gone_since"], time.time(), delta=60)
        store = self.hass.data["snugboard"]["store"]
        for days, left in ((29, 1), (31, 0)):
            later = datetime.now(UTC) + timedelta(days=days)
            with patch.object(store_module, "_now", return_value=later):
                await store.async_tidy()
            self.assertEqual(len(self.disk()["users"]), left)

    async def test_t22_a_user_who_comes_back_keeps_everything(self) -> None:
        await self.guest.save("user", {"theme": "grey"})
        store = self.hass.data["snugboard"]["store"]
        with patch.object(self.hass.auth, "async_get_users", AsyncMock(return_value=[])):
            await store.async_tidy()
        self.assertIn("gone_since", self.disk()["users"][self.guest_user.id])
        await store.async_tidy()
        self.assertNotIn("gone_since", self.disk()["users"][self.guest_user.id])
        self.assertEqual((await self.guest.get())["user"], {"theme": "grey"})


class WhatMayBeSaved(Case):
    async def test_l3_t26_an_error_is_one_line_and_never_forged(self) -> None:
        for key in ("x\n/theme: fake", "<script>\u202e\r\n", "k" * 250):
            settings = {key: 1}
            data = {"layer": "user", "settings": settings, "base_revision": 0}
            text = await self.action_error(data, self.guest_user)
            self.assertEqual(len(text.splitlines()), 2, text)
            error = await self.guest.refused("user", settings)
            self.assertEqual(error["code"], "invalid_settings")
            self.assertEqual(error["errors"][0]["code"], "unknown_key")
            self.assertTrue(error["errors"][0]["path"].isprintable())
            self.assertLess(len(json.dumps(error)), 8192)

    async def test_l4_t23_a_huge_payload_is_refused_quickly_everywhere(self) -> None:
        deep: dict[str, Any] = {}
        for _ in range(900):
            deep = {"a": deep}
        for payload, code in (
            ({f"k{i}": 1 for i in range(200_000)}, "too_large"),
            ({"rooms_order": ["x" * 1_000_000]}, "too_large"),
            ({"rooms_order": list(range(500_000))}, "too_large"),
            (deep, "too_deep"),
        ):
            self.fresh_pace()
            begin = time.monotonic()
            checked = (await self.guest.send("validate", layer="user", settings=payload))["result"]
            refused = await self.guest.refused("user", payload, base_revision=0)
            self.assertLess(time.monotonic() - begin, 1)
            self.assertEqual([e["code"] for e in checked["errors"]], [code])
            self.assertEqual([e["code"] for e in refused["errors"]], [code])
        self.assertFalse(self.path.exists())

    async def test_t23_a_burst_of_100_saves_is_slowed_down(self) -> None:
        answers = []
        base = 0
        for i in range(100):
            text = {"text_scale": 80 + i}
            answers.append(await self.guest.send("save_user", settings=text, base_revision=base))
            base = answers[-1].get("result", {}).get("revision", base)
        codes = [a["error"]["code"] for a in answers if not a["success"]]
        self.assertEqual(sum(a["success"] for a in answers), saving.BURST)
        self.assertEqual(set(codes), {"too_fast"})
        # Another user is not slowed down.
        self.assertTrue((await self.admin.save("user", {"theme": "grey"}))["success"])
        await self.reload()
        self.assertEqual((await self.guest.refused("user", {}))["code"], "too_fast")

    async def test_t23_a_write_that_fails_is_told_and_changes_nothing(self) -> None:
        saved = (await self.admin.save("house", {"theme": "grey"}))["result"]["revision"]
        first = dict(self.panel_config["first"])
        with patch(
            "homeassistant.helpers.storage.write_utf8_file_atomic", side_effect=HomeAssistantError
        ):
            refused = await self.admin.refused("house", {"rooms_order": ["hall"]})
        self.assertEqual(refused["code"], "write_failed")
        # The store of Home Assistant only logs this one: the file is simply still the old one.
        with patch("homeassistant.helpers.storage.write_utf8_file_atomic"):
            refused = await self.admin.refused("house", {"rooms_order": ["hall"]})
        self.assertEqual(refused["code"], "write_failed")
        answer = await self.admin.get()
        self.assertEqual(
            (answer["house"], answer["revisions"]["house"]), ({"theme": "grey"}, saved)
        )
        self.assertEqual(self.panel_config["first"], first)
        self.assertTrue((await self.admin.save("house", {"theme": "white"}))["success"])

    async def test_t46_two_writers_never_overwrite_each_other(self) -> None:
        old = (await self.admin.get())["revisions"]["house"]
        other = Client(self.hass, self.admin_user)
        one = (await other.save("house", {"theme": "grey"}))["result"]["revision"]
        refused = await self.admin.refused("house", {"theme": "white"}, base_revision=old)
        self.assertEqual((refused["code"], refused["revision"]), ("conflict", one))
        # At the same moment: one of them wins.
        both = await asyncio.gather(
            other.send("save_house", settings={"theme": "white"}, base_revision=one),
            self.admin.send("save_house", settings={"theme": "black"}, base_revision=one),
        )
        self.assertEqual(sorted(a["success"] for a in both), [False, True])
        # Also after a restart: the revision is on disk.
        now = (await self.admin.get())["revisions"]["house"]
        self.assertGreater(now, one)
        await self.reload()
        self.assertEqual((await self.admin.get())["revisions"]["house"], now)
        missing = await self.admin.send("save_house", settings={})
        self.assertEqual(missing["error"]["code"], "invalid_format")

    async def test_t46_a_normal_save_never_touches_safety(self) -> None:
        safety = {"deliberate": ["switch.gate"], "expected": ["binary_sensor.smoke"]}
        await self.admin.save("safety", safety)
        self.assertTrue((await self.admin.save("house", {}))["success"])
        refused = await self.admin.refused("house", {"deliberate": []})
        self.assertEqual(refused["errors"][0]["code"], "unknown_key")
        self.assertIn("safety setting", refused["errors"][0]["message"])
        self.assertEqual((await self.guest.get())["safety"], safety)

    async def test_t46_less_safe_needs_exactly_the_list(self) -> None:
        await self.admin.save("safety", {"deliberate": ["switch.gate", "switch.door"]})
        change = {"deliberate": ["switch.door"], "inside": ["binary_sensor.pantry"]}
        refused = await self.admin.refused("safety", change)
        self.assertEqual(refused["code"], "needs_confirmation")
        less = ["deliberate/switch.gate", "inside/binary_sensor.pantry"]
        self.assertEqual(refused["weaker"], less)
        for wrong in ([], less[:1], [*less, "deliberate/switch.door"]):
            refused = await self.admin.refused("safety", change, weaker=wrong)
            self.assertEqual(refused["code"], "needs_confirmation")
        self.assertTrue((await self.admin.save("safety", change, weaker=less))["success"])
        years = {**change, "silent_after_hours": 24 * 365 * 5}
        refused = await self.admin.refused("safety", years, weaker=["silent_after_hours"])
        self.assertEqual(refused["errors"][0]["code"], "out_of_range")

    async def test_t62_a_lock_that_need_not_ask_is_less_safe_and_takes_nothing_else_away(
        self,
    ) -> None:
        """The panel does not listen to it for a lock: see ha-source-settings.test.ts."""
        change = {"not_asked": ["lock.front_door"]}
        refused = await self.admin.refused("safety", change)
        self.assertEqual(refused["code"], "needs_confirmation")
        self.assertEqual(refused["weaker"], ["not_asked/lock.front_door"])
        self.assertEqual((await self.guest.refused("safety", change))["code"], "unauthorized")
        weaker = ["not_asked/lock.front_door"]
        self.assertTrue((await self.admin.save("safety", change, weaker=weaker))["success"])
        self.assertEqual((await self.guest.get())["safety"], change)
        # Somebody who takes a thing out of the list that asks and into this one confirms both.
        asks = {"deliberate": ["switch.gate"]}
        self.assertTrue((await self.admin.save("safety", asks))["success"])
        refused = await self.admin.refused("safety", {"not_asked": ["switch.gate"]})
        self.assertEqual(refused["weaker"], ["deliberate/switch.gate", "not_asked/switch.gate"])

    async def test_t24_the_log_says_who_and_never_what(self) -> None:
        with self.assertLogs(level=logging.DEBUG) as logs:
            answer = await self.admin.save("house", {"rooms": {CANARY: {"name": CANARY}}})
            one = answer["result"]["revision"]
            data = {"layer": "house", "settings": {"rooms_order": [CANARY]}, "base_revision": one}
            two = (await self.action("save_settings", data, self.admin_user))["revision"]
            await self.guest.save("user", {"rooms_order": [CANARY]})
            await self.admin.refused("house", {CANARY: 1})
        ours = [line for line in logs.output if "custom_components.snugboard" in line]
        self.assertEqual(len(ours), 2)
        for line, source, revision in zip(ours, ("websocket", "action"), (one, two), strict=True):
            self.assertIn(f"user {self.admin_user.id} through {source}", line)
            self.assertIn(f"revision {revision}", line)
        self.assertNotIn(CANARY, "\n".join(ours))


class FoundInThe2_1Check(Case):
    """What the independent check of 2.1 found, by its number."""

    async def test_m1_changing_an_answer_changes_nothing(self) -> None:
        house = {"rooms_order": ["hall"], "rooms": {"attic": {"hidden": True}}}
        await self.admin.save("house", house)
        await self.admin.save("safety", {"deliberate": ["switch.gate"]})
        for answer in (
            await self.action("get_settings", {}, self.guest_user),
            await self.guest.get(),
        ):
            answer["house"]["rooms_order"].append("planted")
            answer["house"]["rooms"]["attic"]["hidden"] = False
            answer["safety"]["deliberate"].clear()
        self.panel_config["first"]["rooms_order"].append("planted")
        await self.guest.save("user", {"theme": "grey"})
        after = await self.admin.get()
        self.assertEqual(
            (after["house"], after["safety"]), (house, {"deliberate": ["switch.gate"]})
        )
        self.assertEqual(self.disk()["house"]["settings"], house)
        self.assertEqual(self.disk()["safety"]["settings"], {"deliberate": ["switch.gate"]})

    async def test_l2_a_removed_user_on_an_open_connection(self) -> None:
        gone = await self._user("Gone", "system-admin")
        client = Client(self.hass, gone)
        await self.hass.auth.async_remove_user(gone)
        for layer in ("house", "user", "safety"):
            refused = await client.refused(layer, {}, base_revision=0)
            self.assertEqual(refused["code"], "unauthorized")
        self.assertFalse(self.path.exists())

    async def test_l3_a_revision_never_comes_back_after_a_restore(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        kept = self.path.read_text()
        await self.admin.save("house", {"theme": "white"})
        known = (await self.guest.get())["revisions"]
        await self.start_with(kept)
        await self.admin.save("house", {"theme": "pastel"})
        self.assertEqual((await self.guest.get(known=known))["house"], {"theme": "pastel"})
        stale = await self.admin.refused("house", {"theme": "black"}, base_revision=known["house"])
        self.assertEqual(stale["code"], "conflict")

    async def test_l3_a_clock_that_is_set_back_still_goes_up(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        first = (await self.admin.get())["revisions"]["house"]
        with patch.object(store_module, "_now", return_value=datetime(2020, 1, 1, tzinfo=UTC)):
            await self.admin.save("house", {"theme": "white"})
        self.assertEqual((await self.admin.get())["revisions"]["house"], first + 1)

    async def test_l5_damaged_copies_go_after_30_days(self) -> None:
        await self.start_with("[1]")
        await self.start_with("no json")
        store = self.hass.data["snugboard"]["store"]
        self.assertEqual((len(self.files("damaged")), len(self.files("corrupt"))), (1, 1))
        now = datetime.now(UTC)
        with patch.object(store_module, "_now", return_value=now + timedelta(days=29)):
            await store.async_tidy()
        self.assertEqual((len(self.files("damaged")), len(self.files("corrupt"))), (1, 1))
        self.assertIn("settings_damaged", self.issues())
        # Home Assistant was off for a long time: there is still a moment to look.
        with patch.object(store_module, "_now", return_value=now + timedelta(days=40)):
            await self.reload()
            self.assertEqual((len(self.files("damaged")), len(self.files("corrupt"))), (1, 1))
            await self.hass.data["snugboard"]["store"].async_tidy()
        self.assertEqual((self.files("damaged"), self.files("corrupt")), ([], []))
        # The notice names a file that is gone.
        self.assertNotIn("settings_damaged", self.issues())

    async def test_l5_a_start_after_60_days_removes_them_too(self) -> None:
        await self.start_with("[1]")
        later = datetime.now(UTC) + timedelta(days=61)
        with patch.object(store_module, "_now", return_value=later):
            await self.reload()
        self.assertEqual(self.files("damaged"), [])

    async def test_l6_a_file_put_back_while_it_runs_is_not_overwritten(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        kept = self.path.read_bytes()
        await self.admin.save("house", {"theme": "white"})
        base = (await self.admin.get())["revisions"]["house"]
        self.path.write_bytes(kept)
        self.assertTrue((await self.guest.save("user", {"theme": "black"}))["success"])
        self.assertEqual(self.disk()["house"]["settings"], {"theme": "grey"})
        self.assertEqual((await self.admin.get())["house"], {"theme": "grey"})
        stale = await self.admin.refused("house", {"theme": "pastel"}, base_revision=base)
        self.assertEqual(stale["code"], "conflict")

    async def test_l6_a_newer_or_damaged_file_put_back_while_it_runs(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        newer = json.dumps(
            {"version": VERSION + 1, "minor_version": 1, "key": FILE, "data": {}}
        ).encode()
        self.path.write_bytes(newer)
        refused = await self.admin.refused("house", {"theme": "white"})
        self.assertEqual(refused["code"], "read_only")
        self.assertEqual(self.path.read_bytes(), newer)
        self.assertIn("settings_newer", self.issues())
        self.path.write_bytes(b"[1]")
        await self.hass.data["snugboard"]["store"].async_tidy()
        # Also when nobody saves: the file is not touched before there is a copy.
        self.assertEqual([f.read_bytes() for f in self.files("damaged")], [b"[1]"])
        self.assertNotIn("settings_newer", self.issues())
        self.assertIsNone((await self.admin.get())["problem"])

    async def test_l6_a_file_that_was_removed_is_written_again(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        self.path.unlink()
        self.assertTrue((await self.guest.save("user", {"theme": "black"}))["success"])
        self.assertEqual(self.disk()["house"]["settings"], {"theme": "grey"})

    async def test_l8_a_base_revision_that_is_higher_is_a_conflict(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        now = (await self.admin.get())["revisions"]["house"]
        refused = await self.admin.refused("house", {"theme": "white"}, base_revision=now + 1)
        self.assertEqual((refused["code"], refused["revision"]), ("conflict", now))

    async def test_l4_false_is_no_revision(self) -> None:
        """In Python False is 0, and 0 says that nobody saved yet."""
        file = {"snugboard_settings": VERSION, "settings": {"theme": "grey"}}
        for wrong in (False, True, "0", 0.0, None):
            for layer in ("house", "user", "safety"):
                refused = await self.admin.refused(layer, {}, base_revision=wrong)
                self.assertEqual(refused["code"], "invalid_format", (layer, wrong))
            for name, data in (
                ("save_settings", {"layer": "user", "settings": {"theme": "grey"}}),
                ("import_settings", {"layer": "user", "file": file}),
            ):
                # The schema of Home Assistant refuses it before our code runs.
                with self.assertRaisesRegex(Exception, "base_revision"):
                    await self.action(name, {**data, "base_revision": wrong}, self.guest_user)
        answer = await self.guest.send("get", known={"house": False, "user": 0, "safety": 0})
        self.assertEqual(answer["error"]["code"], "invalid_format")
        self.assertFalse(self.path.exists())

    async def test_l8_after_a_migration_revision_0_is_a_conflict(self) -> None:
        old = {"version": 1, "house": {"theme": "grey"}, "users": {}}
        await self.start_with(
            json.dumps({"version": 1, "minor_version": 1, "key": FILE, "data": old})
        )
        refused = await self.admin.refused("house", {}, base_revision=0)
        self.assertEqual(refused["code"], "conflict")
        self.assertEqual((await self.admin.get())["house"], {"theme": "grey"})

    async def test_l8_the_error_of_an_action_says_the_revision(self) -> None:
        await self.guest.save("user", {"theme": "grey"})
        now = (await self.guest.get())["revisions"]["user"]
        text = await self.action_error(
            {"layer": "user", "settings": {}, "base_revision": 0}, self.guest_user
        )
        self.assertTrue(text.startswith("conflict"), text)
        self.assertIn(f"The revision is now {now}.", text)

    async def test_l8_saving_the_same_again_changes_nothing(self) -> None:
        first = (await self.admin.save("house", {"theme": "grey"}))["result"]["revision"]
        before = self.path.stat().st_mtime_ns
        again = (await self.admin.save("house", {"theme": "grey"}))["result"]["revision"]
        self.assertEqual((again, self.path.stat().st_mtime_ns), (first, before))

    async def test_l8_a_save_while_home_assistant_stops_is_refused(self) -> None:
        with patch.object(HomeAssistant, "is_stopping", True):
            refused = await self.admin.refused("house", {"theme": "grey"})
        self.assertEqual(refused["code"], "write_failed")
        self.assertEqual((await self.admin.get())["house"], {})

    async def test_l8_first_holds_at_most_200_rooms(self) -> None:
        for count, there in ((200, 200), (201, 0)):
            rooms = [f"room_{i}" for i in range(count)]
            await self.admin.save("house", {"rooms_order": rooms})
            self.assertEqual(len(self.panel_config["first"].get("rooms_order", [])), there)

    async def test_l8_without_a_copy_a_damaged_file_is_not_touched(self) -> None:
        with patch.object(backups, "copy_aside", side_effect=OSError):
            data = await self.start_with("[1]")
        self.assertEqual((await self.admin.get())["problem"], "unreadable")
        self.assertEqual((await self.admin.refused("house", {}))["code"], "read_only")
        self.assertEqual(self.path.read_bytes(), data)

    async def test_l8_the_30_days_of_an_unknown_user_go_on_after_a_restart(self) -> None:
        await self.guest.save("user", {"theme": "grey"})
        begin = datetime.now(UTC)
        with patch.object(self.hass.auth, "async_get_users", AsyncMock(return_value=[])):
            for days, left in ((0, 1), (20, 1), (31, 0)):
                now = begin + timedelta(days=days)
                with patch.object(store_module, "_now", return_value=now):
                    await self.reload()
                self.assertEqual(len(self.disk()["users"]), left, days)

    async def test_l8_a_partly_damaged_backup_is_not_used(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        whole = json.loads(self.path.read_bytes())
        for file in self.files("backup"):
            file.unlink()
        now = datetime.now(UTC)
        good = backups.copy_aside(self.path, "backup", now - timedelta(days=2))
        whole["data"]["house"]["settings"] = {"theme": "white"}
        whole["data"]["safety"] = "broken"
        backups.copy_aside(self.path, "backup", now).write_text(json.dumps(whole))
        self.assertTrue(good.exists())
        await self.start_with("no json")
        self.assertEqual((await self.admin.get())["house"], {"theme": "grey"})

    async def test_l8_it_tidies_every_day_until_it_is_unloaded(self) -> None:
        store = self.hass.data["snugboard"]["store"]
        with patch.object(store, "async_tidy", AsyncMock()) as tidy:
            for days, calls in ((1, 1), (2, 2)):
                async_fire(self.hass, timedelta(days=days, hours=1))
                await self.hass.async_block_till_done()
                self.assertEqual(tidy.await_count, calls)
            await self.stop()
            async_fire(self.hass, timedelta(days=9))
            await self.hass.async_block_till_done()
            self.assertEqual(tidy.await_count, 2)
        await self.start()

    async def test_l8_an_unloaded_store_takes_no_save(self) -> None:
        store = self.hass.data["snugboard"]["store"]
        await self.stop()
        with self.assertRaises(store_module.SaveError) as caught:
            await store.async_save("house", "", {"theme": "grey"}, 0)
        self.assertEqual(caught.exception.code, "write_failed")
        await self.start()

    async def test_l8_an_inactive_user_reads_nothing_through_the_action(self) -> None:
        off = await self._user("Off", "system-admin")
        await self.hass.auth.async_update_user(off, is_active=False)
        with self.assertRaises(ServiceValidationError) as caught:
            await self.action("get_settings", {}, off)
        self.assertTrue(str(caught.exception).startswith("unauthorized: "))


class TheFile(Case):
    async def test_t27_no_json_goes_back_to_the_backup(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        # The backup of this day has revision 1, the panel already knows 2.
        await self.admin.save("house", {"theme": "white"})
        known = (await self.admin.get())["revisions"]
        whole = self.path.read_bytes()
        await self.start_with(whole[: len(whole) // 2])
        answer = await self.admin.get(known=known)
        self.assertEqual(answer["house"], {"theme": "grey"})
        self.assertGreater(answer["revisions"]["house"], known["house"])
        self.assertEqual(len(self.files("corrupt")), 1)
        self.assertIn("settings_damaged", self.issues())
        self.assertTrue((await self.admin.save("house", {"theme": "white"}))["success"])

    async def test_t27_no_json_and_no_backup_is_a_home_without_settings(self) -> None:
        await self.start_with('{"version": 2, "da')
        self.assertEqual((await self.admin.get())["house"], {})
        self.assertIn("settings_damaged", self.issues())

    async def test_l1_t27_any_wrong_shape_starts_and_keeps_the_file(self) -> None:
        good = {"revision": 3, "settings": {"theme": "grey"}}
        empty = {"revision": 0, "settings": {}}
        contents: tuple[Any, ...] = (
            {"house": ["not", "an", "object"], "safety": empty, "users": {}},
            {"house": {"revision": -1, "settings": {}}, "safety": empty, "users": {}},
            {"house": {**good, "settings": {"theme": "neon"}}, "safety": empty, "users": {}},
            {"house": empty, "safety": empty, "users": ["x"]},
            {"house": empty, "safety": "x", "users": {}},
            {"house": empty, "safety": empty, "users": {"someone": 5}},
            [],
            None,
            "text",
        )
        for content in contents:
            for old in self.files("damaged"):
                old.unlink()
            data = await self.start_with(
                json.dumps({"version": VERSION, "minor_version": 1, "key": FILE, "data": content})
            )
            self.assertEqual((await self.admin.get())["house"], {}, content)
            self.assertEqual([f.read_bytes() for f in self.files("damaged")], [data])
            self.assertIn("settings_damaged", self.issues())
            # The repaired file is good: the next start is a normal one.
            await self.reload()
            self.assertEqual(len(self.files("damaged")), 1)

    async def test_m1_a_list_or_an_object_in_place_of_any_word_never_stops_the_start(self) -> None:
        gate = {"deliberate": ["switch.gate"]}
        await self.admin.save("house", {"theme": "white", "font": "round", "language": "nl"})
        await self.admin.save("safety", gate)
        good = self.path.read_bytes()
        # What people may send is refused with a reason, and not with an error of ours.
        for key in ("theme", "font", "language"):
            for value in (["grey"], [], {}, {"a": 1}, None, 5):
                self.fresh_pace()
                refused = await self.guest.refused("user", {key: value})
                self.assertEqual(refused["code"], "invalid_settings", (key, value))
        for key in ("theme", "font", "language"):
            for wrong in (["grey"], {"a": ["b"]}):
                envelope = json.loads(good)
                envelope["data"]["house"]["settings"] = {key: wrong}
                await self.start_with(json.dumps(envelope))
                answer = await self.admin.get()
                self.assertEqual(answer["problem"], None, (key, wrong))
                self.assertEqual(answer["house"].get("theme"), "white", (key, wrong))
                self.assertEqual((answer["safety"], answer["safety_problem"]), (gate, None))

    async def test_m1_a_wrong_shape_in_the_modules_never_stops_the_start(self) -> None:
        gate = {"deliberate": ["switch.gate"]}
        row = {"entity": "sensor.dishwasher", "is": ["run"], "title": "Dishes"}
        house = {"theme": "white", "modules": {"now": {"on": True, "rows": {"a": row}}}}
        self.assertTrue((await self.admin.save("house", house))["success"])
        await self.admin.save("safety", gate)
        good = self.path.read_bytes()
        shapes: tuple[Any, ...] = (["grey"], {"a": ["b"]}, 5, None, "x", True)

        def wrong_ones() -> Any:
            for value in shapes:
                yield {"modules": value}
                for name in ("greeting", "now", "controls"):
                    yield {"modules": {name: value}}
                yield {"modules": {"greeting": {"weather": value}}}
                yield {"modules": {"controls": {"lamps": value}}}
                yield {"modules": {"controls": {"items": value}}}
                yield {"modules": {"now": {"rows_order": {"a": value}}}}
                yield {"modules": {"now": {"rows": value}}}
                yield {"modules": {"now": {"rows": {"a": value}}}}
                for key in ("is", "is_not", "above", "below", "open"):
                    yield {"modules": {"now": {"rows": {"a": {**row, key: value}}}}}

        for wrong in wrong_ones():
            if not validation.check_settings("user", wrong).errors:
                # Right after all, such as the number 5 for "above".
                continue
            self.fresh_pace()
            refused = await self.guest.refused("user", wrong)
            self.assertEqual(refused["code"], "invalid_settings", wrong)
        for wrong in (
            {"modules": ["now"]},
            {"modules": {"now": {"rows": ["a"]}}},
            {"modules": {"now": {"rows": {"a": {"entity": ["x"]}}}}},
            {"modules": {"now": {"rows": {"a": {"entity": "sensor.a", "is": {"b": 1}}}}}},
            {"modules": {"now": {"rows": {"a": {"entity": "sensor.a", "open": ["room"]}}}}},
            {"modules": {"now": {"rows": {"a": {"entity": "sensor.a", "above": "5"}}}}},
        ):
            envelope = json.loads(good)
            envelope["data"]["house"]["settings"] = wrong
            await self.start_with(json.dumps(envelope))
            answer = await self.admin.get()
            self.assertEqual((answer["problem"], answer["house"]), (None, house), wrong)
            self.assertEqual((answer["safety"], answer["safety_problem"]), (gate, None), wrong)
            self.assertEqual(self.panel_config["first"].get("modules"), house["modules"], wrong)

    async def test_m1_a_mistake_of_ours_never_stops_the_start(self) -> None:
        """Whatever goes wrong while one file is read: the copies, or a start where everything
        asks first."""
        gate = {"deliberate": ["switch.gate"]}
        await self.admin.save("house", {"theme": "white"})
        await self.admin.save("safety", gate)
        good = self.path.read_text()
        bad = good.replace("switch.gate", "switch.bad")
        self.assertNotEqual(good, bad)
        real = validation.check_settings

        def one_file(layer: str, settings: Any) -> Any:
            if "switch.bad" in json.dumps(settings):
                raise LookupError("switch.bad")
            return real(layer, settings)

        with patch.object(layout, "check_settings", one_file):
            with self.assertLogs("custom_components.snugboard", "ERROR") as logs:
                await self.start_with(bad)
            # What is in the file is not in the log.
            self.assertNotIn("switch.bad", "".join(logs.output))
            answer = await self.guest.get()
            self.assertEqual((answer["safety"], answer["safety_problem"]), (gate, "from_copy"))
            self.assertEqual(answer["house"], {"theme": "white"})
            # The copies fail too: nobody knows whether the file is good. It stays as it is, and
            # everything asks first.
            for file in [*self.files("backup"), *self.files("safety")]:
                file.write_text(bad)
            data = await self.start_with(bad)
            answer = await self.guest.get()
            self.assertEqual(
                (answer["problem"], answer["house"], answer["safety"], answer["safety_problem"]),
                ("unreadable", {}, None, "lost"),
            )
            self.assertEqual((await self.admin.refused("house", {}))["code"], "read_only")
            self.assertEqual(self.path.read_bytes(), data)
        # The mistake is repaired: everything is there again.
        await self.start_with(bad)
        answer = await self.guest.get()
        self.assertEqual((answer["problem"], answer["house"]), (None, {"theme": "white"}))
        self.assertEqual(
            (answer["safety"], answer["safety_problem"]), ({"deliberate": ["switch.bad"]}, None)
        )
        for where in ("newest_backup", "copy_aside"):
            with patch.object(backups, where, side_effect=LookupError):
                await self.start_with(bad.replace('"revision"', '"x"'))
            answer = await self.guest.get()
            self.assertEqual(
                (answer["problem"], answer["house"], answer["safety"], answer["safety_problem"]),
                ("unreadable", {}, None, "lost"),
            )
            self.assertEqual((await self.admin.refused("house", {}))["code"], "read_only")
            self.assertIn("settings_unreadable", self.issues())

    async def test_a_file_that_is_put_back_while_running_is_used(self) -> None:
        # Home Assistant remembers which files there were when it started.
        self.assertFalse(self.path.exists())
        house = {"revision": 4, "settings": {"theme": "grey"}}
        content = {"house": house, "safety": {"revision": 0, "settings": {}}, "users": {}}
        data = await self.start_with(
            json.dumps({"version": VERSION, "minor_version": 1, "key": FILE, "data": content})
        )
        self.assertEqual((await self.admin.get())["house"], {"theme": "grey"})
        self.assertEqual(self.path.read_bytes(), data)

    async def test_l1_t27_an_envelope_that_is_not_one(self) -> None:
        for content in ('{"a": 1}', "[1]", '"x"', "5", '{"version": "x"}', '{"version": 0}'):
            await self.start_with(content)
            answer = await self.admin.get()
            self.assertEqual((answer["house"], answer["problem"]), ({}, None), content)

    async def test_t27_one_damaged_layer_leaves_the_others(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
        await self.guest.save("user", {"theme": "white"})
        await self.admin.save("safety", {"deliberate": ["switch.gate"]})
        store = self.hass.data["snugboard"]["store"]
        await self.hass.async_add_executor_job(
            lambda: backups.backup(self.path, datetime.now(UTC), always=True)
        )
        envelope = json.loads(self.path.read_bytes())
        envelope["data"]["safety"] = "broken"
        envelope["data"]["house"]["settings"] = {"theme": "white"}
        await self.start_with(json.dumps(envelope))
        self.assertIsNot(self.hass.data["snugboard"]["store"], store)
        answer = await self.guest.get()
        self.assertEqual(answer["house"], {"theme": "white"})
        self.assertEqual(answer["user"], {"theme": "white"})
        self.assertEqual(answer["safety"], {"deliberate": ["switch.gate"]})

    async def test_t27_lost_safety_settings_are_not_empty_ones(self) -> None:
        """Without a copy nobody knows what asked first, until an administrator saved it again."""
        gate = {"deliberate": ["switch.gate"], "expected": ["binary_sensor.smoke"]}
        await self.admin.save("safety", gate)
        await self.admin.save("house", {"setup_done": True})
        good = self.path.read_bytes()

        def broken(value: Any) -> str:
            envelope = json.loads(good)
            if value is None:
                del envelope["data"]["safety"]
            else:
                envelope["data"]["safety"] = value
            return json.dumps(envelope)

        one_bad_id = {"revision": 1, "settings": {**gate, "expected": ["binary_sensor.smoke", 5]}}
        files = {
            "missing": broken(None),
            "wrong": broken({"revision": 1, "settings": {"deliberate": "switch.gate"}}),
            "one bad id": broken(one_bad_id),
            "no json": "{ this is not json",
        }
        for name, text in files.items():
            for wanted in ({}, gate):
                for file in [*self.files("backup"), *self.files("safety")]:
                    file.unlink()
                self.fresh_pace()
                await self.start_with(text)
                # Also after the next start, when the file itself is good again.
                await self.reload()
                answer = await self.guest.get()
                self.assertEqual(
                    (answer["problem"], answer["safety"], answer["safety_problem"]),
                    (None, None, "lost"),
                    name,
                )
                self.assertEqual(answer["house"], {} if name == "no json" else {"setup_done": True})
                # Another layer can be saved, and that does not make them known.
                await self.guest.save("user", {"theme": "grey"})
                self.assertEqual((await self.guest.get())["safety_problem"], "lost")
                self.assertEqual(
                    (await self.guest.refused("safety", wanted))["code"], "unauthorized"
                )
                refused = await self.admin.refused("safety", wanted)
                self.assertEqual(
                    (refused["code"], refused["weaker"]), ("needs_confirmation", ["lost"])
                )
                saved = await self.admin.save("safety", wanted, weaker=["lost"])
                self.assertTrue(saved["success"])
                await self.reload()
                answer = await self.guest.get()
                self.assertEqual((answer["safety"], answer["safety_problem"]), (wanted, None), name)

    async def test_m1_t27_a_safety_choice_of_later_that_day_is_in_a_copy(self) -> None:
        """The daily copy is of the first save of a day, so the newest safety has its own."""
        first = {"deliberate": ["switch.gate"]}
        later = {"deliberate": ["switch.gate", "switch.garage"], "expected": ["binary_sensor.co"]}
        begin = datetime.now(UTC)
        with patch.object(store_module, "_now", return_value=begin):
            await self.admin.save("safety", first)
        with patch.object(store_module, "_now", return_value=begin + timedelta(seconds=1)):
            await self.admin.save("safety", later)
        for scale in range(100, 107):
            self.fresh_pace()
            await self.admin.save("house", {"text_scale": scale})
        # Many saves make one file, and the daily copies stay.
        self.assertEqual((len(self.files("safety")), len(self.files("backup"))), (1, 1))
        envelope = json.loads(self.path.read_bytes())
        envelope["data"]["safety"] = "broken"
        await self.start_with(json.dumps(envelope))
        await self.reload()
        answer = await self.guest.get()
        self.assertEqual((answer["safety"], answer["safety_problem"]), (later, "from_copy"))
        copied = int((begin + timedelta(seconds=1)).timestamp() * 1000)
        self.assertEqual(answer["safety_copy_from"], copied)
        self.assertEqual(answer["house"], {"text_scale": 106})
        # Another layer does not end it. The same settings, saved by an administrator, do.
        await self.guest.save("user", {"theme": "grey"})
        self.assertEqual((await self.guest.get())["safety_problem"], "from_copy")
        self.assertTrue((await self.admin.save("safety", later))["success"])
        await self.reload()
        answer = await self.guest.get()
        self.assertEqual(
            (answer["safety"], answer["safety_problem"], answer["safety_copy_from"]),
            (later, None, None),
        )

    async def test_m1_a_home_that_was_updated_gets_its_safety_copy_at_the_start(self) -> None:
        await self.admin.save("safety", {"deliberate": ["switch.gate"]})
        for file in self.files("safety"):
            file.unlink()
        await self.reload()
        self.assertEqual(len(self.files("safety")), 1)

    async def test_l3_no_action_says_that_the_house_was_set_up(self) -> None:
        done = {"theme": "grey", "setup_done": True}
        found = await self.action("validate_settings", {"layer": "house", "settings": done})
        self.assertEqual([error["code"] for error in found["errors"]], ["only_on_screen"])
        user = await self._user("Agent", "system-admin")
        base = (await self.admin.get())["revisions"]["house"]
        call = {"layer": "house", "settings": done, "base_revision": base}
        with self.assertRaises(ServiceValidationError) as caught:
            await self.action("save_settings", call, user)
        self.assertIn("/setup_done", str(caught.exception))
        self.assertEqual((await self.admin.get())["house"], {})
        # The screen may, and then an action keeps it.
        await self.admin.save("house", {"setup_done": True})
        call["base_revision"] = (await self.admin.get())["revisions"]["house"]
        await self.action("save_settings", call, user)
        self.assertEqual((await self.admin.get())["house"], done)

    async def test_a_new_home_has_no_lost_safety_settings(self) -> None:
        answer = await self.guest.get()
        self.assertEqual((answer["safety"], answer["safety_problem"]), ({}, None))
        await self.admin.save("house", {"theme": "grey"})
        await self.reload()
        self.assertEqual((await self.guest.get())["safety_problem"], None)

    async def test_two_administrators_and_an_old_revision_of_safety(self) -> None:
        await self.admin.save("safety", {"deliberate": ["switch.gate", "switch.door"]})
        old = (await self.admin.get())["revisions"]["safety"]
        now = {"deliberate": ["switch.gate", "switch.door"], "expected": ["binary_sensor.co"]}
        other = Client(self.hass, await self._user("Second", "system-admin"))
        await other.save("safety", now, base_revision=old)
        # The yes to an older list does not count for what somebody else saved in between.
        late = await self.admin.refused(
            "safety",
            {"deliberate": ["switch.door"]},
            base_revision=old,
            weaker=["deliberate/switch.gate"],
        )
        self.assertEqual(late["code"], "conflict")
        self.assertEqual((await self.admin.get())["safety"], now)

    async def test_t27_t28_a_file_from_a_newer_version_is_not_touched(self) -> None:
        for version, minor in ((VERSION + 1, 1), (99, 1), (VERSION, 7)):
            content = {"version": version, "minor_version": minor, "key": FILE, "data": {"new": 1}}
            data = await self.start_with(json.dumps(content))
            answer = await self.admin.get()
            self.assertEqual((answer["problem"], answer["house"]), ("newer", {}))
            self.assertFalse(answer["may_save_house"])
            self.fresh_pace()
            for layer in ("house", "user", "safety"):
                refused = await self.admin.refused(layer, {"theme": "grey"}, base_revision=0)
                self.assertIn(refused["code"], ("read_only", "invalid_settings"))
            self.assertEqual(self.path.read_bytes(), data)
            self.assertIn("settings_newer", self.issues())
        await self.stop()
        self.path.unlink()
        await self.start()
        self.assertNotIn("settings_newer", self.issues())

    async def test_t28_version_1_is_migrated_with_a_backup(self) -> None:
        old = {"version": 1, "house": {"theme": "grey"}}
        old["users"] = {self.guest_user.id: {"text_scale": 120}}
        data = await self.start_with(
            json.dumps({"version": 1, "minor_version": 1, "key": FILE, "data": old})
        )
        answer = await self.guest.get()
        self.assertEqual(
            (answer["house"], answer["user"]), ({"theme": "grey"}, {"text_scale": 120})
        )
        self.assertEqual(json.loads(self.path.read_bytes())["version"], VERSION)
        self.assertEqual([f.read_bytes() for f in self.files("backup")], [data])

    async def test_t28_a_failing_migration_leaves_the_file(self) -> None:
        def fail(_data: Any) -> Any:
            raise RuntimeError("planted")

        content = {"version": 1, "minor_version": 1, "key": FILE, "data": {"house": {}}}
        with patch.dict(layout.MIGRATIONS, {1: fail}):
            data = await self.start_with(json.dumps(content))
        self.assertEqual((await self.admin.get())["problem"], "migration")
        self.assertEqual(self.path.read_bytes(), data)
        self.assertIn("settings_migration", self.issues())

    async def test_a_file_that_cannot_be_read_is_not_touched(self) -> None:
        await self.stop()
        self.path.mkdir()
        await self.start()
        self.assertEqual((await self.admin.get())["problem"], "unreadable")
        self.assertEqual((await self.admin.refused("house", {}))["code"], "read_only")
        self.assertTrue(self.path.is_dir())

    async def test_backups_once_a_day_three_at_most_and_none_older_than_30_days(self) -> None:
        begin = datetime.now(UTC)
        for day in range(6):
            now = begin + timedelta(days=day)
            with patch.object(store_module, "_now", return_value=now):
                await self.admin.save("house", {"text_scale": 100 + day})
                await self.admin.save("house", {"text_scale": 120 + day})
            self.fresh_pace()
        kept = self.files("backup")
        self.assertEqual(len(kept), 3)
        scales = [
            json.loads(f.read_bytes())["data"]["house"]["settings"]["text_scale"] for f in kept
        ]
        self.assertEqual(scales, [103, 104, 105])
        store = self.hass.data["snugboard"]["store"]
        with patch.object(store_module, "_now", return_value=begin + timedelta(days=60)):
            await store.async_tidy()
        self.assertEqual(self.files("backup"), [])

    async def test_a_save_during_a_reload_is_not_lost_in_silence(self) -> None:
        store = self.hass.data["snugboard"]["store"]
        await store.async_close()
        with self.assertRaises(store_module.SaveError) as caught:
            await store.async_save("house", "", {"theme": "grey"}, 0)
        self.assertEqual(caught.exception.code, "write_failed")


if __name__ == "__main__":
    unittest.main(verbosity=1)
