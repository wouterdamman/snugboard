"""Settings in a file, and back (contract 2.7a). Without Home Assistant.

A file holds one layer and never a safety setting. It says nothing about who made it. What comes in
is hostile (T31): the shape is checked here, and the settings in it go through the check of every
save.
"""

from __future__ import annotations

import copy
import json
from typing import Any, Final

from .const import SETTINGS_VERSION
from .validation import SettingsError, shown

# The key that says what the file is, with the version of the format.
MARK: Final = "snugboard_settings"
LEFT_OUT: Final = "left_out"
SETTINGS: Final = "settings"

NAMES: Final = "names"
ACCESSIBILITY: Final = "accessibility"
# What can be left out, in the order in which a file says it.
PARTS: Final = (ACCESSIBILITY, NAMES)
# What makes a dashboard easier to read says something about a person (T51).
ACCESSIBILITY_KEYS: Final = (
    "text_scale",
    "font",
    "high_contrast",
    "extra_labels",
    "reduce_motion",
)
# Whether somebody answered the questions of the setup is about this home and this person. A file
# never says it: another home would then not be asked what opens a door (decision 0040).
SETUP_DONE: Final = "setup_done"
# The first version of the format that had files. A newer version only added keys since.
_FIRST: Final = 3
# The longest text of a file, in characters: the largest layer, with room for how it is written.
MAX_FILE: Final = 256 * 1024
# Where a name can be: in every entry of these.
_NAMED: Final = ("rooms", "items")


def rows_of(settings: dict[str, Any]) -> dict[str, Any]:
    """The rows of the module Now. Their titles are names that somebody typed."""
    rows: dict[str, Any] = settings.get("modules", {}).get("now", {}).get("rows", {})
    return rows


def media_of(settings: dict[str, Any]) -> dict[str, Any]:
    """The module Media. A source called radio can be a favourite with a name in it."""
    media: dict[str, Any] = settings.get("modules", {}).get("media", {})
    return media


class NotAFile(Exception):
    """This is no file that this version can read."""

    def __init__(self, path: str, code: str, message: str) -> None:
        super().__init__(code)
        self.error: SettingsError = {"path": path, "code": code, "message": message}


def to_file(settings: dict[str, Any], *, names: bool, accessibility: bool) -> dict[str, Any]:
    """One layer as a file. `left_out` says what was asked, not whether there was something."""
    kept = copy.deepcopy(settings)
    kept.pop(SETUP_DONE, None)
    if not accessibility:
        for key in ACCESSIBILITY_KEYS:
            kept.pop(key, None)
    if not names:
        for group in _NAMED:
            entries = {
                key: {name: value for name, value in entry.items() if name != "name"}
                for key, entry in kept.pop(group, {}).items()
            }
            # A room that only had a name says nothing any more.
            if entries := {key: entry for key, entry in entries.items() if entry}:
                kept[group] = entries
        for row in rows_of(kept).values():
            row.pop("title", None)
        media_of(kept).pop("radio", None)
    asked = {NAMES: names, ACCESSIBILITY: accessibility}
    return {
        MARK: SETTINGS_VERSION,
        LEFT_OUT: [part for part in PARTS if not asked[part]],
        SETTINGS: kept,
    }


def read_text(text: str) -> Any:
    """What a file says, from its text. Raises NotAFile. The reader stops at a number, a depth or a
    word that is no JSON, so nothing strange comes further than this."""
    if len(text) > MAX_FILE:
        raise NotAFile("", "too_large", f"A file has at most {MAX_FILE} characters.")
    try:
        return json.loads(text, parse_constant=_no_constant)
    except ValueError, RecursionError:
        raise NotAFile(
            "", "not_a_file", "This is not a file of Snugboard: it is no JSON."
        ) from None


def _no_constant(name: str) -> None:
    """NaN and Infinity are not JSON, although Python reads them."""
    raise ValueError(name)


def from_file(file: Any) -> tuple[Any, list[str]]:
    """The settings in a file, not checked yet, and what was left out. Raises NotAFile.

    A file that does not say what was left out may have left out everything.
    """
    if not isinstance(file, dict) or MARK not in file:
        raise NotAFile("", "not_a_file", f"This is not a file of Snugboard: {MARK} is missing.")
    # One unknown key is enough: a hostile file could have a million.
    for key in file:
        if key not in (MARK, LEFT_OUT, SETTINGS):
            name = shown(key) if isinstance(key, str) else "?"
            raise NotAFile("", "unknown_key", f"A file of Snugboard has no {name}.")
    version = file[MARK]
    if not isinstance(version, int) or isinstance(version, bool) or version < 1:
        raise NotAFile(f"/{MARK}", "wrong_type", "This must be the version of the format.")
    if version > SETTINGS_VERSION:
        raise NotAFile(
            f"/{MARK}", "newer", "This file is from a newer version of Snugboard. Update first."
        )
    if version < _FIRST:
        raise NotAFile(f"/{MARK}", "older", "There are no files with this version of the format.")
    left_out = file.get(LEFT_OUT, list(PARTS))
    if (
        not isinstance(left_out, list)
        or len(left_out) > len(PARTS)
        or any(not isinstance(part, str) or part not in PARTS for part in left_out)
    ):
        raise NotAFile(f"/{LEFT_OUT}", "not_one_of", f"This is a list of: {', '.join(PARTS)}.")
    return file.get(SETTINGS), left_out


def keep_left_out(
    settings: dict[str, Any], left_out: list[str], now: dict[str, Any]
) -> dict[str, Any]:
    """The settings of a file, with what it left out as it is `now`. Both are checked settings.

    So an import never takes away the larger text of somebody, and never the names they gave.
    """
    merged = copy.deepcopy(settings)
    merged.pop(SETUP_DONE, None)
    if SETUP_DONE in now:
        merged[SETUP_DONE] = now[SETUP_DONE]
    if ACCESSIBILITY in left_out:
        for key in ACCESSIBILITY_KEYS:
            if key in now:
                merged.setdefault(key, now[key])
    if NAMES in left_out:
        for group in _NAMED:
            for key, entry in now.get(group, {}).items():
                if "name" in entry:
                    merged.setdefault(group, {}).setdefault(key, {}).setdefault(
                        "name", entry["name"]
                    )
        # Only for a row that the file has too: a title alone is no row.
        rows = rows_of(merged)
        for key, row in rows_of(now).items():
            if "title" in row and key in rows:
                rows[key].setdefault("title", row["title"])
        # The same for the radio: only when the file has the page.
        if "radio" in media_of(now) and media_of(merged):
            media_of(merged).setdefault("radio", media_of(now)["radio"])
    return merged


def without_titles(settings: dict[str, Any], file: dict[str, Any]) -> dict[str, Any]:
    """The checked settings of a file, without the titles and the radio that it says it left out.

    Somebody who shares such a file trusts what it says. A file that says nothing keeps its titles.
    """
    if NAMES not in file.get(LEFT_OUT, ()):
        return settings
    kept = copy.deepcopy(settings)
    for row in rows_of(kept).values():
        row.pop("title", None)
    media_of(kept).pop("radio", None)
    return kept


def names_in(settings: dict[str, Any]) -> int:
    """How many names somebody typed. A name can say who sleeps where."""
    named = sum("name" in entry for group in _NAMED for entry in settings.get(group, {}).values())
    radio = len(media_of(settings).get("radio", ()))
    return named + radio + sum("title" in row for row in rows_of(settings).values())
