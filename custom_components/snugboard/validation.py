"""Validation of Snugboard settings (contract 2.1, sections 2 and 3). No Home Assistant in here.

The format is described in one place, `settings.schema.json`. This module reads that file and knows
only the words of JSON Schema that it uses, so no package is needed. Settings are hostile input: the
limits come first, and no message repeats more than a short, escaped piece of what was sent.
"""

from __future__ import annotations

import json
import re
import unicodedata
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Final, NamedTuple, TypedDict

LAYERS: Final = ("house", "user", "safety")

MAX_BYTES: Final = 64 * 1024
MAX_DEPTH: Final = 8
MAX_ENTRIES: Final = 2_000
MAX_TEXT: Final = 256
MAX_ERRORS: Final = 50
MAX_SHOWN: Final = 64

SCHEMA_FILE: Final = Path(__file__).parent / "settings.schema.json"
# Read once, when the integration is imported. Home Assistant does that outside its event loop.
SCHEMA: Final[dict[str, Any]] = json.loads(SCHEMA_FILE.read_text(encoding="utf-8"))

# Joiners belong to names: families of emoji and some languages need them.
_JOINERS: Final = "\u200c\u200d"
_NO_JOINERS: Final = str.maketrans("", "", _JOINERS)
# Letters by their category, but nobody sees them.
_EMPTY_LETTERS: Final = "\u115f\u1160\u2800\u3164\uffa0"

# As the panel reads it (frontend/src/design/look.ts).
_COLOUR: Final = re.compile(r"theme|#[0-9a-fA-F]{6}")

_NOT_CHECKED: Final = {"description", "x-id-of", "x-not-used-yet"}
_CHECKED: Final = {
    "$ref",
    "additionalProperties",
    "enum",
    "items",
    "maximum",
    "maxItems",
    "maxLength",
    "minimum",
    "minLength",
    "properties",
    "propertyNames",
    "type",
    "uniqueItems",
    "x-colour",
    "x-house-only",
    "x-visible",
}


class SettingsError(TypedDict):
    """One problem in submitted settings. `path` is a JSON pointer."""

    path: str
    code: str
    message: str


class Checked(NamedTuple):
    """The result of a check: a plain copy of what was sent, only to be stored without errors."""

    settings: dict[str, Any]
    errors: list[SettingsError]
    not_applied: list[str]
    size: int
    # Every id in the settings: its path, what it is an id of ("area" or "entity"), and the id.
    ids: list[tuple[str, str, str]]


class _Refused(Exception):
    """Ends the first walk at the first excess."""

    def __init__(self, path: str, code: str, message: str) -> None:
        super().__init__(code)
        self.error: SettingsError = {"path": path, "code": code, "message": message}


def whole_number(value: Any) -> int:
    """For the schema of a revision. True and False are numbers in Python, and a client that sends
    false for "none" would save as if nobody had saved before. Raises ValueError."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError("expected a whole number")
    return value


def shown(text: str) -> str:
    """A short piece of hostile text on one line, without characters that cannot be seen."""
    cut = text[:MAX_SHOWN]
    safe = "".join(c if c.isprintable() else f"\\u{ord(c):04x}" for c in cut)
    return safe if len(text) <= MAX_SHOWN else safe + "..."


def _hidden_in(text: str, allowed: str) -> str | None:
    """The first character that nobody can see: control, line breaks, direction marks and such."""
    for char in text:
        category = unicodedata.category(char)
        if char in allowed or not (category in ("Cc", "Cf", "Zl", "Zp") or char in _EMPTY_LETTERS):
            continue
        return char
    return None


def join(path: str, key: str) -> str:
    """Add one key to a JSON pointer (RFC 6901)."""
    return f"{path}/{shown(key).replace('~', '~0').replace('/', '~1')}"


def _plain_text(value: str, path: str) -> str:
    if len(value) > MAX_TEXT:
        raise _Refused(path, "too_large", f"A text may have at most {MAX_TEXT} characters.")
    text = str(value)
    try:
        text.encode("utf-8")
    except UnicodeEncodeError:
        raise _Refused(path, "wrong_type", "This text is not valid Unicode.") from None
    return text


class _Copier:
    """Copies JSON values into plain ones and stops at the first excess, so its cost is limited."""

    def __init__(self) -> None:
        self.entries = 0

    def _count(self, path: str, more: int) -> None:
        self.entries += more
        if self.entries > MAX_ENTRIES:
            raise _Refused(
                path, "too_large", f"Settings may have at most {MAX_ENTRIES} keys and list entries."
            )

    def copy(self, value: Any, path: str = "", depth: int = 1) -> Any:
        if value is None or isinstance(value, bool):
            return value
        if isinstance(value, str):
            return _plain_text(value, path)
        if isinstance(value, int):
            # Longer numbers cannot be written as JSON by Home Assistant.
            if not -(2**53) < value < 2**53:
                raise _Refused(path, "out_of_range", "This number is too large.")
            return int(value)
        if isinstance(value, float):
            if value != value or value in (float("inf"), float("-inf")):
                raise _Refused(path, "wrong_type", "This is not a number.")
            return float(value)
        if not isinstance(value, dict | list):
            raise _Refused(path, "wrong_type", "This is not a JSON value.")
        if depth > MAX_DEPTH:
            raise _Refused(path, "too_deep", f"Settings may be at most {MAX_DEPTH} levels deep.")
        self._count(path, len(value))
        if isinstance(value, list):
            return [self.copy(v, f"{path}/{i}", depth + 1) for i, v in enumerate(value)]
        out: dict[str, Any] = {}
        for key, inner in value.items():
            if not isinstance(key, str):
                raise _Refused(path, "wrong_type", "Every key must be a text.")
            clean = _plain_text(key, path)
            out[clean] = self.copy(inner, join(path, clean), depth + 1)
        return out


def _resolve(node: Mapping[str, Any]) -> dict[str, Any]:
    """Follow `$ref` inside the file. Words next to it stay."""
    merged = dict(node)
    while "$ref" in merged:
        target = SCHEMA["$defs"][merged.pop("$ref").removeprefix("#/$defs/")]
        merged = {**target, **merged}
    unknown = set(merged) - _CHECKED - _NOT_CHECKED
    if unknown:
        # A word that is not checked would be a promise that nobody keeps.
        raise ValueError(f"settings.schema.json uses words that are not checked: {unknown}")
    return merged


_TYPES: Final[dict[str, tuple[type | tuple[type, ...], str]]] = {
    "object": (dict, "an object"),
    "array": (list, "a list"),
    "string": (str, "a text"),
    "integer": (int, "a whole number"),
    "number": ((int, float), "a number"),
    "boolean": (bool, "true or false"),
}


class _Checker:
    def __init__(self, layer: str) -> None:
        self.layer = layer
        self.errors: list[SettingsError] = []
        self.not_applied: list[str] = []
        self.ids: list[tuple[str, str, str]] = []

    def _add(self, path: str, code: str, message: str) -> None:
        if len(self.errors) < MAX_ERRORS:
            self.errors.append({"path": path, "code": code, "message": message})

    def check(self, value: Any, node: Mapping[str, Any], path: str) -> None:
        rule = _resolve(node)
        if rule.get("x-not-used-yet"):
            self.not_applied.append(path)
        if rule.get("x-house-only") and self.layer != "house":
            self._add(path, "house_only", "Only the layer of the house can say this.")
            return
        kind = rule.get("type")
        if kind is not None:
            wanted, words = _TYPES[kind]
            if not isinstance(value, wanted) or (
                kind in ("integer", "number") and isinstance(value, bool)
            ):
                self._add(path, "wrong_type", f"This must be {words}.")
                return
        if "enum" in rule:
            if not isinstance(value, str):
                self._add(path, "wrong_type", "This must be a text.")
                return
            if value not in rule["enum"]:
                self._add(path, "not_one_of", f"This must be one of: {', '.join(rule['enum'])}.")
        if isinstance(value, int) and "minimum" in rule:
            low, high = rule["minimum"], rule["maximum"]
            if not low <= value <= high:
                self._add(path, "out_of_range", f"This must be from {low} to {high}, not {value}.")
        if isinstance(value, str):
            self._length(value, rule, path)
        elif isinstance(value, list):
            self._list(value, rule, path)
        elif isinstance(value, dict):
            self._object(value, rule, path)

    def _length(self, value: str, rule: Mapping[str, Any], path: str) -> None:
        if "x-id-of" in rule:
            self.ids.append((path, rule["x-id-of"], value))
        low, high = rule.get("minLength", 0), rule.get("maxLength", MAX_TEXT)
        # Spaces alone are no name and no id.
        if not low <= len(value) <= high or (low > 0 and not value.translate(_NO_JOINERS).strip()):
            self._add(path, "wrong_length", f"This must have {low} to {high} characters.")
            return
        if rule.get("x-colour") and not _COLOUR.fullmatch(value):
            self._add(path, "not_a_colour", "This must be a colour such as #3b82f6, or theme.")
        if rule.get("x-visible"):
            hidden = _hidden_in(value, "" if "x-id-of" in rule else _JOINERS)
            if hidden is not None:
                self._add(
                    path,
                    "not_visible",
                    f"This has a character that nobody can see (U+{ord(hidden):04X}). Remove it.",
                )

    def _list(self, value: list[Any], rule: Mapping[str, Any], path: str) -> None:
        most = rule.get("maxItems", len(value))
        if len(value) > most:
            self._add(path, "out_of_range", f"This can have at most {most}, not {len(value)}.")
        seen: set[str] = set()
        for index, entry in enumerate(value):
            here = f"{path}/{index}"
            self.check(entry, rule["items"], here)
            if rule.get("uniqueItems") and isinstance(entry, str):
                if entry in seen:
                    self._add(here, "duplicate", "This is in the list twice.")
                seen.add(entry)

    def _object(self, value: dict[str, Any], rule: Mapping[str, Any], path: str) -> None:
        known = rule.get("properties", {})
        others = rule.get("additionalProperties", False)
        for key, inner in value.items():
            here = join(path, key)
            if "propertyNames" in rule:
                self._length(key, _resolve(rule["propertyNames"]), here)
            if key in known:
                self.check(inner, known[key], here)
            elif others is False:
                self._add(here, "unknown_key", self._unknown(key, path))
            else:
                self.check(inner, others, here)

    @staticmethod
    def _unknown(key: str, path: str) -> str:
        if path == "" and key in SCHEMA["$defs"]["safety"]["properties"]:
            return "This is a safety setting. It is not part of a layer."
        return "This is not a setting."


def check_settings(layer: str, settings: Any) -> Checked:
    """Check settings for `layer`. Stores nothing. Callers store `settings` only without errors."""
    if layer not in LAYERS:
        raise ValueError("layer")
    if not isinstance(settings, dict):
        message = "Settings must be an object."
        return Checked({}, [{"path": "", "code": "wrong_type", "message": message}], [], 0, [])
    try:
        plain: dict[str, Any] = _Copier().copy(settings)
    except _Refused as refused:
        return Checked({}, [refused.error], [], 0, [])
    size = len(json.dumps(plain, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    if size > MAX_BYTES:
        message = f"Settings may be at most {MAX_BYTES} bytes, these are {size}."
        return Checked({}, [{"path": "", "code": "too_large", "message": message}], [], size, [])
    checker = _Checker(layer)
    checker.check(plain, SCHEMA["$defs"][layer], "")
    return Checked(plain, checker.errors, checker.not_applied, size, checker.ids)


CONDITIONS: Final = ("is", "is_not", "above", "below")
# Their state always says something, so without a condition nothing ever starts or ends.
_NEEDS_CONDITION: Final = (
    "sensor",
    "select",
    "input_select",
    "number",
    "input_number",
    "input_text",
    "text",
)


def rows_that_never_show(settings: Mapping[str, Any]) -> list[str]:
    """Paths of the rows of Now that name an entity and can never show. Of checked settings only.

    A row without an entity is fine: a person hides a row of the house that way."""
    rows = settings.get("modules", {}).get("now", {}).get("rows", {})
    return [
        join("/modules/now/rows", key)
        for key, row in rows.items()
        if row.get("is") == []
        or (
            row.get("entity", "").split(".")[0] in _NEEDS_CONDITION
            and not any(name in row for name in CONDITIONS)
        )
    ]


# The states that Home Assistant defines, for what can take part in Now. The page "Extras" has the
# same list (frontend/src/edit/modules.ts); a test compares them.
KNOWN_STATES: Final = {
    "binary_sensor": "on off",
    "climate": "off heat cool heat_cool auto dry fan_only",
    "cover": "open closed opening closing",
    "fan": "on off",
    "group": "on off open closed locked unlocked home not_home ok problem",
    "humidifier": "on off",
    "input_boolean": "on off",
    "lawn_mower": "docked error idle mowing paused returning",
    "light": "on off",
    "media_player": "off on idle playing paused buffering standby",
    "remote": "on off",
    "script": "on off",
    "switch": "on off",
    "timer": "active idle paused",
    "vacuum": "cleaning docked error idle paused returning",
    "valve": "open closed opening closing",
    "weather": "clear-night cloudy exceptional fog hail lightning "
    "lightning-rainy partlycloudy pouring rainy snowy snowy-rainy sunny windy windy-variant",
}


def _bare(state: str) -> str:
    """Without capitals, spaces and the signs that a device writes for a space."""
    return re.sub(r"[\s_-]+", "", state.lower())


def odd_states(
    row: Mapping[str, Any], entity: str, now: str | None, options: Any
) -> list[tuple[str, str, str]]:
    """The states of a row that its entity does not have now and does not list: the path in the row,
    the code and the message. `now` is None when nobody knows the state.

    States are compared exactly on the dashboard, so `Run` never matches `run`."""
    usual = KNOWN_STATES.get(entity.split(".")[0], "").split()
    listed = [s for s in options if isinstance(s, str)] if isinstance(options, list) else usual
    if now is not None:
        listed = [*listed, now]
    found: list[tuple[str, str, str]] = []
    for key in ("is", "is_not"):
        for index, state in enumerate(row.get(key, ())):
            if state in listed:
                continue
            known = next((other for other in listed if _bare(other) == _bare(state)), None)
            if known is not None:
                message = (
                    f"Home Assistant writes {shown(known)}, and {shown(state)} is another text."
                )
                found.append((f"/{key}/{index}", "state_differs", message))
                continue
            message = f"{shown(state)} only counts when Home Assistant writes it exactly like that."
            if now is not None:
                message += f" Now it says {shown(now)}."
            found.append((f"/{key}/{index}", "state_not_listed", message))
    return found


_LESS_SAFE_WITHOUT: Final = ("deliberate", "expected")
_LESS_SAFE_WITH: Final = ("inside", "not_asked", "not_watched")
DEFAULT_SILENT_HOURS: Final = 24


def weaker_safety(old: Mapping[str, Any], new: Mapping[str, Any]) -> list[str]:
    """What makes the house less safe when `new` replaces `old`: "<key>/<entity id>", sorted."""
    weaker: list[str] = []
    for key in _LESS_SAFE_WITHOUT:
        weaker += [f"{key}/{i}" for i in set(old.get(key, ())) - set(new.get(key, ()))]
    for key in _LESS_SAFE_WITH:
        weaker += [f"{key}/{i}" for i in set(new.get(key, ())) - set(old.get(key, ()))]
    hours = "silent_after_hours"
    if new.get(hours, DEFAULT_SILENT_HOURS) > old.get(hours, DEFAULT_SILENT_HOURS):
        weaker.append(hours)
    return sorted(weaker)
