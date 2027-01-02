"""The settings on disk and in memory (contract 2.1, section 5).

Memory changes only after the file was written, and a layout is never changed in place: every save
makes a new one. Opening the file never raises, so a damaged one cannot stop the integration.
"""

from __future__ import annotations

import asyncio
import copy
import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Final, override

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, UnsupportedStorageVersionError
from homeassistant.helpers.issue_registry import (
    IssueSeverity,
    async_create_issue,
    async_delete_issue,
)
from homeassistant.helpers.storage import Store, get_internal_store_manager

from . import backups
from .const import DOMAIN, SETTINGS_VERSION, STORAGE_KEY
from .layout import Layout, Section, empty_layout, empty_section, lost_section, migrate, read_layout
from .validation import weaker_safety

_LOGGER: Final = logging.getLogger(__name__)

# More rooms than this do not go with the registration of the panel: they come one question later.
MAX_FIRST: Final = 200
# The same for what the house says about the modules, in characters.
MAX_FIRST_MODULES: Final = 8 * 1024
# How the dashboard looks: the first draw needs it.
LOOK_KEYS: Final = (
    "theme",
    "accent",
    "text_scale",
    "font",
    "high_contrast",
    "extra_labels",
    "reduce_motion",
    "language",
)
# A damaged file is kept for 30 days. At a start it gets longer: Home Assistant may have been off
# since then, and somebody must have a day to look at it.
KEEP_DAMAGED_AT_START: Final = timedelta(days=60)


class SaveError(Exception):
    """A save that was refused. Nothing was stored. `code` is part of the contract."""

    def __init__(self, code: str, message: str, **more: Any) -> None:
        """`more` goes into the answer, next to the code and the message."""
        super().__init__(message)
        self.code = code
        self.message = message
        self.more = more


class _MigrationFailed(Exception):
    """The file is of an older version and could not be brought to this one."""


def _now() -> datetime:
    return datetime.now(UTC)


def _moment() -> int:
    """Milliseconds since 1970. A revision is at least this, so after an older file is put back no
    number means something else than it did before (decision 0034)."""
    return int(_now().timestamp() * 1000)


class _File(Store[dict[str, Any]]):
    """Home Assistant's store, with our migrations."""

    @override
    async def _async_migrate_func(
        self, old_major_version: int, old_minor_version: int, old_data: Any
    ) -> dict[str, Any]:
        if old_major_version >= SETTINGS_VERSION:
            # Only the minor version differs, and we never write one: this file is not ours.
            raise UnsupportedStorageVersionError(self.key, old_major_version, SETTINGS_VERSION)
        if old_major_version < 1:
            raise ValueError("no such version")
        try:
            await self.hass.async_add_executor_job(
                lambda: backups.backup(Path(self.path), _now(), always=True)
            )
            migrated: dict[str, Any] = migrate(old_major_version, old_data)
        except Exception as err:
            raise _MigrationFailed from err
        return migrated


class SettingsStore:
    """Holds the settings and writes them to disk. Who may do what is decided in saving.py."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Create the store. Call async_load before use."""
        self._hass = hass
        self._file = _File(
            hass,
            SETTINGS_VERSION,
            STORAGE_KEY,
            atomic_writes=True,
            # A layout is never changed after it was made, so another thread may read it.
            serialize_in_event_loop=False,
        )
        self._path = Path(self._file.path)
        self._layout: Layout = empty_layout()
        self._lock = asyncio.Lock()
        self._closed = False
        # The file as we last read or wrote it (backups.signature).
        self._seen: tuple[int, int, int] | None = None
        # Why nothing can be saved: "newer", "unreadable", "migration", or None when all is well.
        self.problem: str | None = None
        # What the first draw of the panel needs of the house. The registration of the panel holds
        # this same object, so it is changed in place (decision 0031). Never safety settings.
        self.first: dict[str, Any] = {}

    # Reading

    async def async_load(self) -> None:
        """Read the file. A missing file is a home without settings."""
        run = self._hass.async_add_executor_job
        self._seen = await run(backups.signature, self._path)
        existed = self._seen is not None
        self.problem = None
        raw: Any = None
        lost = False
        # Home Assistant remembers which files there were when it started. Somebody who puts a file
        # back and loads Snugboard again must not get an empty one written over it.
        get_internal_store_manager(self._hass).async_invalidate(STORAGE_KEY)
        try:
            raw = await self._file.async_load()
            if raw is None and existed:
                # Put aside by Home Assistant, or still there with nothing in it.
                lost = not await run(self._path.exists)
                raw = None if lost else []
        except UnsupportedStorageVersionError:
            self.problem = "newer"
        except _MigrationFailed:
            _LOGGER.exception("The settings file could not be migrated and was not changed")
            self.problem = "migration"
        except HomeAssistantError:
            self.problem = "unreadable"
        except Exception:
            # JSON, but not the envelope of Home Assistant. Not logged as it is: it may hold names.
            _LOGGER.warning("The settings file does not have the shape of a settings file")
            raw = []
        if self.problem is not None:
            self._layout = empty_layout()
        elif existed or raw is not None:
            try:
                await self._async_take(raw, lost)
            except Exception as err:
                # A mistake of ours. Start without settings, leave the file alone, and never say
                # that nothing asks first. The text of the error may hold a name: not logged.
                _LOGGER.error("The settings file could not be used: %s", type(err).__name__)
                self._layout = {**empty_layout(), "safety": lost_section()}
                self.problem = "unreadable"
        self._show_problem()
        self._fill_first()

    async def _async_follow(self) -> None:
        """Read the file again when somebody else changed it, for example put an older one back.

        Without this the next save would write what we remember over it. A file that is gone is
        written again: Snugboard is still there, so its settings are too.
        """
        now = await self._hass.async_add_executor_job(backups.signature, self._path)
        if now is not None and now != self._seen:
            _LOGGER.info("The settings file was changed by something else and is read again")
            await self.async_load()

    async def _async_take(self, raw: Any, lost: bool) -> None:
        """Use what was read. What is damaged comes from the newest backup. Raises when nobody knows
        whether a part is damaged: the file then stays as it is."""
        run = self._hass.async_add_executor_job
        layout, damaged = read_layout(raw)
        if not damaged:
            self._layout = layout
            return
        spare = await run(backups.newest_backup, self._path)
        self._layout, _ = read_layout(raw, spare, _moment(), last=True)
        try:
            if lost:
                # Home Assistant already put the file aside.
                kept = await run(backups.newest_corrupt, self._path)
            else:
                kept = (await run(backups.copy_aside, self._path, "damaged", _now())).name
        except OSError:
            # Without a copy the file must not be written again.
            _LOGGER.exception("The damaged settings file could not be copied")
            self.problem = "unreadable"
            return
        _LOGGER.error(
            "The settings file was damaged (%s). It was kept as %s, and a backup was %s",
            ", ".join(sorted(set(damaged))),
            kept,
            "used" if spare and spare.keys() > {"unsure"} else "not found",
        )
        async_create_issue(
            self._hass,
            DOMAIN,
            "settings_damaged",
            is_fixable=False,
            # It stays after a restart, until the administrator has seen it.
            is_persistent=True,
            severity=IssueSeverity.ERROR,
            translation_key="settings_damaged",
            translation_placeholders={"file": kept},
        )
        try:
            await self._async_write(self._layout)
        except SaveError:
            _LOGGER.warning("The repaired settings could not be written yet")

    def _show_problem(self) -> None:
        for name in ("newer", "unreadable", "migration"):
            issue = f"settings_{name}"
            if name != self.problem:
                async_delete_issue(self._hass, DOMAIN, issue)
                continue
            async_create_issue(
                self._hass,
                DOMAIN,
                issue,
                is_fixable=False,
                severity=IssueSeverity.ERROR,
                translation_key=issue,
                translation_placeholders={"file": self._path.name},
            )

    def _fill_first(self) -> None:
        house = self._layout["house"]["settings"]
        order = house.get("rooms_order", [])
        rooms = {
            area_id: seen
            for area_id, room in house.get("rooms", {}).items()
            if (seen := {key: room[key] for key in ("hidden", "name") if room.get(key)})
        }
        self.first.clear()
        if 0 < len(order) + len(rooms) <= MAX_FIRST:
            # The shape of a layer, so the panel reads it as it reads every layer.
            self.first.update(rooms_order=list(order), rooms=rooms)
        # Always: it is small, and a first draw in other colours would flash.
        self.first.update({key: house[key] for key in LOOK_KEYS if key in house})
        # A module stands above the rooms: when it came later, the rooms would move.
        modules = house.get("modules", {})
        if len(json.dumps(modules)) <= MAX_FIRST_MODULES:
            self.first.update({"modules": copy.deepcopy(modules)} if modules else {})

    def _section(self, layer: str, user_id: str) -> Section:
        if layer != "user":
            section: Section = self._layout[layer]
            return section
        return self._layout["users"].get(user_id) or empty_section()

    def revisions(self, user_id: str) -> dict[str, int]:
        """The revision of everything that this user can see."""
        return {
            name: self._section(name, user_id)["revision"] for name in ("house", "user", "safety")
        }

    def settings(self, user_id: str) -> dict[str, Any]:
        """Everything that this user can see. A copy: the caller may do with it what it wants."""
        return {
            name: copy.deepcopy(self._section(name, user_id)["settings"])
            for name in ("house", "user", "safety")
        }

    @property
    def safety_lost(self) -> bool:
        """The safety settings were damaged, and nobody has saved them again yet."""
        return "lost" in self._layout["safety"]

    @property
    def safety_from_copy(self) -> int | None:
        """The moment of the copy that the safety settings came back from, until somebody saved
        them again. Milliseconds since 1970."""
        when: int | None = self._layout["safety"].get("from_copy")
        return when

    # Writing

    async def async_save(
        self,
        layer: str,
        user_id: str,
        settings: dict[str, Any],
        base_revision: int,
        weaker: list[str] | None = None,
    ) -> int:
        """Replace one layer. `settings` was checked. Returns the revision. Raises SaveError."""
        async with self._lock:
            if self._closed:
                raise SaveError("write_failed", "Snugboard is being loaded again. Try again.")
            await self._async_follow()
            if self.problem is not None:
                raise SaveError("read_only", "The settings file cannot be used. See Repairs.")
            old = self._section(layer, user_id)
            if old["revision"] != base_revision:
                raise SaveError(
                    "conflict",
                    "The settings changed in the meantime. Read them again first.",
                    revision=old["revision"],
                )
            revision: int = old["revision"]
            lost = layer == "safety" and self.safety_lost
            again = lost or (layer == "safety" and self.safety_from_copy is not None)
            if old["settings"] == settings and not again:
                return revision
            if layer == "safety":
                less = weaker_safety(old["settings"], settings)
                if lost:
                    # Everything asks first now. After this only what is in the list does.
                    less = sorted([*less, "lost"])
                if less and sorted(weaker or []) != less:
                    raise SaveError(
                        "needs_confirmation",
                        "This makes the house less safe. Send the list back to confirm it.",
                        weaker=less,
                    )
            revision = max(revision + 1, _moment())
            section: Section = {"revision": revision, "settings": settings}
            if layer == "user":
                users = {**self._layout["users"], user_id: section}
                await self._async_write({**self._layout, "users": users})
            else:
                await self._async_write({**self._layout, layer: section})
            return revision

    async def _async_write(self, layout: Layout) -> None:
        """Write, look whether it is really on disk, and only then use it."""
        run = self._hass.async_add_executor_job
        if self._hass.is_stopping:
            # Home Assistant would write it later, when nobody can be told that it failed.
            raise SaveError("write_failed", "Home Assistant is stopping.")
        try:
            await self._file.async_save(layout)
            written = await run(backups.holds, self._path, layout)
            self._seen = await run(backups.signature, self._path)
        except Exception:
            _LOGGER.exception("The settings could not be written")
            written = False
        if not written:
            raise SaveError("write_failed", "The settings could not be written to disk.")
        self._layout = layout
        self._fill_first()
        try:
            now = _now()
            # First what protects the house: the daily copy may be of this morning.
            await run(backups.keep_safety, self._path, layout["safety"], now)
            await run(backups.backup, self._path, now)
        except OSError:
            _LOGGER.warning("The settings were saved, but no backup could be made")

    async def async_remove_user(self, user_id: str) -> None:
        """Forget the layer of a user who was removed."""
        async with self._lock:
            if self._closed:
                return
            await self._async_follow()
            if self.problem is not None or user_id not in self._layout["users"]:
                return
            users = {key: value for key, value in self._layout["users"].items() if key != user_id}
            try:
                await self._async_write({**self._layout, "users": users})
            except SaveError:
                _LOGGER.warning("The settings of a removed user are still on disk")

    async def async_tidy(self, *, start: bool = False) -> None:
        """Remove old copies, and layers whose user has been unknown for 30 days.

        A user can be removed while we do not listen. Not at once: when Home Assistant's own list
        of users was lost and repaired, the same users come back.
        """
        known = {user.id for user in await self._hass.auth.async_get_users()}
        now = _now()
        async with self._lock:
            if self._closed:
                return
            await self._async_follow()
            await self._async_tidy_damaged(now, start)
            if self.problem is not None:
                return
            users: dict[str, Section] = {}
            for user_id, section in self._layout["users"].items():
                since = section.get("gone_since")
                if user_id in known:
                    users[user_id] = {k: v for k, v in section.items() if k != "gone_since"}
                elif since is None or since > now.timestamp():
                    users[user_id] = {**section, "gone_since": now.timestamp()}
                elif now.timestamp() - since <= backups.KEEP_FOR.total_seconds():
                    users[user_id] = section
            try:
                if users != self._layout["users"]:
                    await self._async_write({**self._layout, "users": users})
                run = self._hass.async_add_executor_job
                # A home that was updated has none yet.
                await run(backups.keep_safety, self._path, self._layout["safety"], now)
                await run(backups.tidy, self._path, now)
            except SaveError, OSError:
                _LOGGER.warning("Old settings could not be removed yet")

    async def _async_tidy_damaged(self, now: datetime, start: bool) -> None:
        keep_for = KEEP_DAMAGED_AT_START if start else backups.KEEP_FOR
        try:
            left = await self._hass.async_add_executor_job(
                backups.tidy_damaged, self._path, now, keep_for
            )
        except OSError:
            _LOGGER.warning("An old damaged settings file could not be removed yet")
            return
        if not left:
            # The notice names a file that is not there any more.
            async_delete_issue(self._hass, DOMAIN, "settings_damaged")

    async def async_close(self) -> None:
        """Wait for a save that is going on, and refuse the next one: a new store takes over."""
        async with self._lock:
            self._closed = True
