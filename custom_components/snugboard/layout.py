"""The settings file: its shape, its migrations and how a damaged one is read (contract 2.1,
section 5). Pure functions without Home Assistant, so every old version has a fixture in the tests.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping
from typing import Any, Final

from .const import SETTINGS_VERSION
from .validation import check_settings

_LOGGER: Final = logging.getLogger(__name__)

MAX_REVISION: Final = 2**53

type Section = dict[str, Any]
type Layout = dict[str, Any]


def empty_section() -> Section:
    """A layer that nobody has changed."""
    return {"revision": 0, "settings": {}}


def empty_layout() -> Layout:
    """A home without settings."""
    return {"house": empty_section(), "safety": empty_section(), "users": {}}


def lost_section() -> Section:
    """Safety settings that were damaged, without a copy to put in their place. That is not the same
    as nothing chosen: it stays until an administrator saved them again."""
    return {**empty_section(), "lost": True}


def section_from_copy(section: Section, when: float) -> Section:
    """Safety settings that were damaged and came back from a copy of this moment, in milliseconds
    since 1970. What was chosen after it is not in it, so somebody has to look: the mark stays until
    an administrator saved them. Settings that were a copy already keep the older moment."""
    if "lost" in section or "from_copy" in section:
        return section
    return {**section, "from_copy": int(when)}


def _from_1(data: Any) -> Any:
    """Version 1 had no revisions, no safety settings, and its own version inside the data."""

    def section(settings: Any) -> Any:
        return {"revision": 1, "settings": settings}

    old = data if isinstance(data, Mapping) else {}
    users = old.get("users") or {}
    if isinstance(users, Mapping):
        users = {user_id: section(settings) for user_id, settings in users.items()}
    return {"house": section(old.get("house") or {}), "safety": empty_section(), "users": users}


def _from_2(data: Any) -> Any:
    """Version 3 adds an accent colour and the theme of the device. Everything old stays good."""
    return data


def _from_3(data: Any) -> Any:
    """Version 4 adds the language and whether the setup was done. Everything old stays good."""
    return data


def _from_4(data: Any) -> Any:
    """Version 5 adds the font. Everything old stays good."""
    return data


def _from_5(data: Any) -> Any:
    """Version 6 adds the modules. Everything old stays good, and every module is off."""
    return data


# From this version to the next one. A migration keeps what it does not understand: reading the
# result finds what is damaged.
MIGRATIONS: Final[dict[int, Callable[[Any], Any]]] = {
    1: _from_1,
    2: _from_2,
    3: _from_3,
    4: _from_4,
    5: _from_5,
}


def migrate(version: int, data: Any) -> Any:
    """Bring data of an older version to this one."""
    for step in range(version, SETTINGS_VERSION):
        data = MIGRATIONS[step](data)
    return data


def _read_section(layer: str, raw: Any) -> Section | None:
    """A good section as a plain copy, or None when it is damaged."""
    if not isinstance(raw, Mapping):
        return None
    revision = raw.get("revision")
    # A larger number changes in a browser, and then nobody could save any more.
    if (
        isinstance(revision, bool)
        or not isinstance(revision, int)
        or not 0 <= revision < MAX_REVISION
    ):
        return None
    try:
        checked = check_settings(layer, raw.get("settings"))
    except Exception as err:
        # A mistake of ours. It costs this section, and the copies are tried: never the start of the
        # integration. Only the kind of error is logged, because its text may hold a name.
        _LOGGER.error("The %s settings could not be checked: %s", layer, type(err).__name__)
        return None
    if checked.errors:
        return None
    section: Section = {"revision": revision, "settings": checked.settings}
    gone_since = raw.get("gone_since")
    if layer == "user" and isinstance(gone_since, int | float) and not isinstance(gone_since, bool):
        section["gone_since"] = gone_since
    if layer == "safety" and raw.get("lost", False) is not False:
        section["lost"] = True
    if layer == "safety" and "from_copy" in raw:
        when = raw["from_copy"]
        if isinstance(when, bool) or not isinstance(when, int) or not 0 <= when < MAX_REVISION:
            return None
        section["from_copy"] = when
    return section


def read_layout(
    raw: Any, backup: Layout | None = None, revision: int = 0
) -> tuple[Layout, list[str]]:
    """Read the data of the file. Never raises.

    Returns the layout and the names of the damaged parts. A damaged part comes from `backup`, or is
    empty: one bad layer never takes the others with it. Safety settings without a backup are lost
    and not empty, because empty means that nothing asks first. It gets at least `revision`: the
    number in a backup is older than what somebody may have read already.
    """
    source: Mapping[str, Any] = raw if isinstance(raw, Mapping) else {}
    spare = backup or {**empty_layout(), "safety": lost_section()}

    def restored(section: Section) -> Section:
        return {**section, "revision": max(section["revision"], revision)}

    layout = empty_layout()
    damaged: list[str] = []
    for name in ("house", "safety"):
        section = _read_section(name, source.get(name))
        if section is None:
            damaged.append(name)
            section = restored(spare[name])
        layout[name] = section
    users = source.get("users")
    if not isinstance(users, Mapping):
        damaged.append("users")
        layout["users"] = {key: restored(value) for key, value in spare["users"].items()}
        return layout, damaged
    for user_id, value in users.items():
        section = _read_section("user", value)
        if section is None:
            damaged.append("user")
            kept = spare["users"].get(user_id)
            section = restored(kept) if kept else None
        if section is not None:
            layout["users"][str(user_id)] = section
    return layout, damaged
