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
from custom_components.snugboard import backups, layout, saving
from custom_components.snugboard import store as store_module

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
        hass.http = SimpleNamespace(async_register_static_paths=AsyncMock())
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
            patch.object(snugboard, "panel_module_url", return_value="/panel.js?v=1"),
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
        self.assertEqual((await self.guest.save("user", {}))["result"]["revision"], 2)
        answer = await self.guest.get()
        self.assertEqual((answer["house"], answer["user"]), ({"theme": "grey"}, {}))

    async def test_what_is_stored_but_not_used_yet_is_said(self) -> None:
        settings = {"theme": "grey", "rooms_order": ["hall"]}
        answer = await self.admin.save("house", settings)
        self.assertEqual(answer["result"]["not_applied"], ["/theme"])

    async def test_the_first_draw_has_the_order_of_the_house_without_a_new_registration(
        self,
    ) -> None:
        first = self.panel_config["first"]
        rooms = {"attic": {"hidden": True}, "hall": {"hidden": False}}
        await self.admin.save("house", {"rooms_order": ["kitchen"], "rooms": rooms})
        self.assertIs(self.panel_config["first"], first)
        self.assertEqual(first, {"rooms_order": ["kitchen"], "rooms": {"attic": {"hidden": True}}})
        await self.reload()
        self.assertIsNot(self.panel_config["first"], first)
        self.assertEqual(self.panel_config["first"], first)
        safety = {"deliberate": ["switch.gate"]}
        self.assertTrue((await self.admin.save("safety", safety))["success"])
        self.assertNotIn("switch.gate", json.dumps(self.panel_config))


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
        self.assertEqual((read["user"], read["revisions"]["user"]), ({"theme": "white"}, 1))
        self.assertTrue(read["may_save_house"])
        data = {
            "layer": "user",
            "user_id": guest,
            "base_revision": 1,
            "settings": {"theme": "white", "rooms_order": [CANARY]},
        }
        with self.assertLogs("custom_components.snugboard", "INFO") as logs:
            answer = await self.action("save_settings", data, self.admin_user)
        self.assertEqual(answer["revision"], 2)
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
        for i in range(100):
            text = {"text_scale": 80 + i}
            answers.append(await self.guest.send("save_user", settings=text, base_revision=i))
        codes = [a["error"]["code"] for a in answers if not a["success"]]
        self.assertEqual(sum(a["success"] for a in answers), saving.BURST)
        self.assertEqual(set(codes), {"too_fast"})
        # Another user is not slowed down.
        self.assertTrue((await self.admin.save("user", {"theme": "grey"}))["success"])
        await self.reload()
        self.assertEqual((await self.guest.refused("user", {}))["code"], "too_fast")

    async def test_t23_a_write_that_fails_is_told_and_changes_nothing(self) -> None:
        await self.admin.save("house", {"theme": "grey"})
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
        self.assertEqual((answer["house"], answer["revisions"]["house"]), ({"theme": "grey"}, 1))
        self.assertEqual(self.panel_config["first"], first)
        self.assertTrue((await self.admin.save("house", {"theme": "white"}))["success"])

    async def test_t46_two_writers_never_overwrite_each_other(self) -> None:
        old = (await self.admin.get())["revisions"]["house"]
        other = Client(self.hass, self.admin_user)
        await other.save("house", {"theme": "grey"})
        refused = await self.admin.refused("house", {"theme": "white"}, base_revision=old)
        self.assertEqual((refused["code"], refused["revision"]), ("conflict", 1))
        # At the same moment: one of them wins.
        both = await asyncio.gather(
            other.send("save_house", settings={"theme": "white"}, base_revision=1),
            self.admin.send("save_house", settings={"theme": "black"}, base_revision=1),
        )
        self.assertEqual(sorted(a["success"] for a in both), [False, True])
        # Also after a restart: the revision is on disk.
        await self.reload()
        self.assertEqual((await self.admin.get())["revisions"]["house"], 2)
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

    async def test_t24_the_log_says_who_and_never_what(self) -> None:
        with self.assertLogs(level=logging.DEBUG) as logs:
            await self.admin.save("house", {"rooms": {CANARY: {"name": CANARY}}})
            data = {"layer": "house", "settings": {"rooms_order": [CANARY]}, "base_revision": 1}
            await self.action("save_settings", data, self.admin_user)
            await self.guest.save("user", {"rooms_order": [CANARY]})
            await self.admin.refused("house", {CANARY: 1})
        ours = [line for line in logs.output if "custom_components.snugboard" in line]
        self.assertEqual(len(ours), 2)
        for line, source, revision in zip(ours, ("websocket", "action"), (1, 2), strict=True):
            self.assertIn(f"user {self.admin_user.id} through {source}", line)
            self.assertIn(f"revision {revision}", line)
        self.assertNotIn(CANARY, "\n".join(ours))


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
                json.dumps({"version": 2, "minor_version": 1, "key": FILE, "data": content})
            )
            self.assertEqual((await self.admin.get())["house"], {}, content)
            self.assertEqual([f.read_bytes() for f in self.files("damaged")], [data])
            self.assertIn("settings_damaged", self.issues())
            # The repaired file is good: the next start is a normal one.
            await self.reload()
            self.assertEqual(len(self.files("damaged")), 1)

    async def test_a_file_that_is_put_back_while_running_is_used(self) -> None:
        # Home Assistant remembers which files there were when it started.
        self.assertFalse(self.path.exists())
        house = {"revision": 4, "settings": {"theme": "grey"}}
        content = {"house": house, "safety": {"revision": 0, "settings": {}}, "users": {}}
        data = await self.start_with(
            json.dumps({"version": 2, "minor_version": 1, "key": FILE, "data": content})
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

    async def test_t27_t28_a_file_from_a_newer_version_is_not_touched(self) -> None:
        for version, minor in ((3, 1), (99, 1), (2, 7)):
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
        self.assertEqual(json.loads(self.path.read_bytes())["version"], 2)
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
