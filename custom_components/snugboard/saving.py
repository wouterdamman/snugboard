"""The one way in for every save (contract 2.1, section 4): who, how often, what, then the store.

The WebSocket commands and the actions both come through here, so no route can skip a check.
"""

from __future__ import annotations

import logging
import time
from typing import Any, Final

from homeassistant.auth.models import User
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry, entity_registry

from .const import DOMAIN, SETTINGS_VERSION
from .exchange import (
    SETUP_DONE,
    NotAFile,
    from_file,
    keep_left_out,
    names_in,
    read_text,
    rows_of,
    to_file,
    without_titles,
)
from .store import SaveError, SettingsStore
from .validation import (
    MAX_ERRORS,
    SettingsError,
    check_settings,
    join,
    odd_states,
    rows_that_never_show,
    shown,
)

_LOGGER: Final = logging.getLogger(__name__)

STORE_KEY: Final = "store"
_PACE_KEY: Final = "pace"

# Ten saves at once, then one every three seconds.
BURST: Final = 10
SECONDS_PER_SAVE: Final = 3.0


def get_store(hass: HomeAssistant) -> SettingsStore:
    """The store of the integration. Raises SaveError while it is not loaded."""
    store: SettingsStore | None = hass.data.get(DOMAIN, {}).get(STORE_KEY)
    if store is None:
        raise SaveError("not_loaded", "Snugboard is not set up, or is being loaded again.")
    return store


def refusal(user: User | None, layer: str) -> str | None:
    """Why this user may not write this layer, or None when it is allowed."""
    if user is None:
        return (
            "Saving needs a user. A call without a user (automation or script) is refused, "
            "and so is a user that no longer exists. Call it with the access of a person."
        )
    if not user.is_active:
        return "This user is not active."
    if user.system_generated:
        return "A user that Home Assistant made for itself cannot save settings."
    if layer != "user" and not user.is_admin:
        return f"Only an administrator can change the {layer} settings."
    return None


def _keep_pace(hass: HomeAssistant, user_id: str) -> None:
    """Every try counts. The count stays when the integration is loaded again."""
    paces: dict[str, tuple[float, float]] = hass.data[DOMAIN].setdefault(_PACE_KEY, {})
    now = time.monotonic()
    left, at = paces.get(user_id, (float(BURST), now))
    left = min(float(BURST), left + (now - at) / SECONDS_PER_SAVE)
    if left < 1:
        paces[user_id] = (left, now)
        raise SaveError("too_fast", "Too many saves. Wait a few seconds.")
    paces[user_id] = (left - 1, now)


def _odd_states(hass: HomeAssistant, layer: str, settings: dict[str, Any]) -> list[SettingsError]:
    """States in the rows of Now that the entity does not have now and does not list."""
    house: dict[str, Any] = {}
    if layer == "user":
        # A person can change when a row of the house shows, without naming its entity again.
        house = rows_of(get_store(hass).settings("")["house"])
    found: list[SettingsError] = []
    for key, row in rows_of(settings).items():
        entity = row.get("entity", house.get(key, {}).get("entity"))
        state = None if entity is None else hass.states.get(entity)
        if state is None:
            continue
        now = None if state.state in ("unavailable", "unknown", "") else state.state
        for path, code, message in odd_states(row, entity, now, state.attributes.get("options")):
            where = join("/modules/now/rows", key) + path
            found.append({"path": where, "code": code, "message": message})
    return found


def check(hass: HomeAssistant, layer: str, settings: Any) -> dict[str, Any]:
    """The answer of `validate`. Stores nothing.

    An id that does not exist is a warning and no error: a room can come back, and a save must not
    fail because somebody removed a lamp.
    """
    checked = check_settings(layer, settings)
    areas, entities = area_registry.async_get(hass), entity_registry.async_get(hass)
    warnings: list[SettingsError] = []
    for path, kind, wanted in checked.ids:
        if kind == "area":
            exists = areas.async_get_area(wanted) is not None
        else:
            exists = hass.states.get(wanted) is not None or entities.async_get(wanted) is not None
        if exists:
            continue
        if len(warnings) == MAX_ERRORS:
            break
        message = f"Home Assistant has no {kind} with the id {shown(wanted)}. It is ignored."
        warnings.append({"path": path, "code": f"unknown_{kind}", "message": message})
    if not checked.errors:
        message = "This row never shows: a sensor or a select needs is, is_not, above or below."
        for path in rows_that_never_show(checked.settings)[: MAX_ERRORS - len(warnings)]:
            warnings.append({"path": path, "code": "never_shows", "message": message})
        warnings += _odd_states(hass, layer, checked.settings)[: MAX_ERRORS - len(warnings)]
    return {
        "valid": not checked.errors,
        "errors": checked.errors,
        "warnings": warnings,
        "not_applied": checked.not_applied,
    }


def only_on_screen(hass: HomeAssistant, layer: str, settings: Any) -> list[SettingsError]:
    """What an action may not do: say that the setup of the house was done.

    That ends the question which switch opens a door, and only an administrator can answer it.
    """
    if layer != "house" or not isinstance(settings, dict) or settings.get(SETUP_DONE) is not True:
        return []
    if get_store(hass).settings("")["house"].get(SETUP_DONE) is True:
        return []
    message = "Only an administrator can say this, on the screen. Leave it as you read it."
    return [{"path": f"/{SETUP_DONE}", "code": "only_on_screen", "message": message}]


async def async_whose_layer(hass: HomeAssistant, user: User | None, user_id: str | None) -> User:
    """The user whose own layer an action is about: the caller, or somebody else.

    Somebody else only for an administrator, so that nobody needs the access of another person to
    set up a dashboard for them (T50). Raises SaveError.
    """
    if user is None or not user.is_active:
        raise SaveError("unauthorized", refusal(user, "user") or "")
    if user_id is None or user_id == user.id:
        return user
    if not user.is_admin or user.system_generated:
        # The same words whether that user exists or not.
        raise SaveError("unauthorized", "Only an administrator can use the layer of another user.")
    other = await hass.auth.async_get_user(user_id)
    if other is None or not other.is_active or other.system_generated:
        raise SaveError("unknown_user", "There is no active person with this user id.")
    return other


def read_settings(hass: HomeAssistant, user: User, known: Any = None) -> dict[str, Any]:
    """The answer of `get`: only what this user may see, and never the layer of somebody else."""
    store = get_store(hass)
    revisions = store.revisions(user.id)
    answer = {"version": SETTINGS_VERSION, "revisions": revisions, "problem": store.problem}
    if known == revisions:
        return {**answer, "unchanged": True}
    settings = store.settings(user.id)
    when = store.safety_from_copy
    return {
        **answer,
        **settings,
        # Lost is not empty: whoever reads this must not think that nothing was chosen.
        "safety": None if store.safety_lost else settings["safety"],
        "safety_problem": "lost" if store.safety_lost else "from_copy" if when else None,
        # The moment of that copy, in milliseconds since 1970.
        "safety_copy_from": when,
        "may_save_house": store.problem is None and refusal(user, "house") is None,
    }


def export_settings(
    hass: HomeAssistant, user: User, layer: str, *, names: bool, accessibility: bool
) -> dict[str, Any]:
    """One layer that this user can see, as a file. Never the safety settings."""
    if layer not in ("house", "user"):
        raise ValueError("layer")
    settings: dict[str, Any] = get_store(hass).settings(user.id)[layer]
    file = to_file(settings, names=names, accessibility=accessibility)
    return {"file": file, "name_count": names_in(settings)}


async def async_import_settings(
    hass: HomeAssistant, user: User | None, layer: str, file: Any, base_revision: int | None
) -> dict[str, Any]:
    """Put a file in one layer, in the place of what is there. Raises SaveError.

    Without a base revision nothing is stored: the answer says what the layer would be.
    """
    reason = refusal(user, layer)
    if user is None or reason is not None:
        raise SaveError("unauthorized", reason or "")
    store = get_store(hass)
    now: dict[str, Any] = store.settings(user.id)[layer]
    revision = store.revisions(user.id)[layer]
    try:
        settings, left_out = from_file(file)
    except NotAFile as wrong:
        raise SaveError("invalid_settings", "Nothing was stored.", errors=[wrong.error]) from None
    checked = check_settings(layer, settings)
    if checked.errors:
        raise SaveError("invalid_settings", "Nothing was stored.", errors=checked.errors)
    wanted = keep_left_out(without_titles(checked.settings, file), left_out, now)
    found = check(hass, layer, wanted)
    if found["errors"]:
        # Together with what was kept it can be too large.
        raise SaveError("invalid_settings", "Nothing was stored.", errors=found["errors"])
    answer = {"warnings": found["warnings"], "not_applied": found["not_applied"]}
    if base_revision is None:
        return {**answer, "saved": False, "settings": wanted, "revision": revision}
    saved = await async_save_settings(hass, user, layer, wanted, base_revision, source="import")
    return {**answer, "saved": True, "settings": wanted, "revision": saved["revision"]}


async def async_look_at_file(
    hass: HomeAssistant, user: User, layer: str, text: str
) -> dict[str, Any]:
    """What a file would make of one layer, from its text. Stores nothing. Raises SaveError.

    The screen sends the text and not what it read from it: this is the one place that reads a file.
    """
    try:
        file = read_text(text)
    except NotAFile as wrong:
        raise SaveError("invalid_settings", "Nothing was stored.", errors=[wrong.error]) from None
    return await async_import_settings(hass, user, layer, file, None)


async def async_save_settings(
    hass: HomeAssistant,
    user: User | None,
    layer: str,
    settings: Any,
    base_revision: int,
    *,
    source: str,
    weaker: list[str] | None = None,
    user_id: str | None = None,
) -> dict[str, Any]:
    """Save one layer for `user`. Raises SaveError, and then nothing was stored.

    `user_id`: the user whose own layer it is, when that is not `user` (async_whose_layer).
    """
    if user is not None:
        # An open connection keeps its user object, also when that user was removed.
        user = await hass.auth.async_get_user(user.id)
    reason = refusal(user, layer)
    if user is None or reason is not None:
        raise SaveError("unauthorized", reason or "")
    if user_id is not None and layer != "user":
        raise SaveError("invalid_settings", "A user id only goes with the layer of a user.")
    owner = await async_whose_layer(hass, user, user_id)
    store = get_store(hass)
    _keep_pace(hass, user.id)
    checked = check_settings(layer, settings)
    errors = checked.errors or (only_on_screen(hass, layer, settings) if source == "action" else [])
    if errors:
        raise SaveError(
            "invalid_settings",
            "Settings are not valid. Nothing was stored.",
            errors=errors,
        )
    revision = await store.async_save(layer, owner.id, checked.settings, base_revision, weaker)
    if (layer != "user" or owner is not user) and revision != base_revision:
        # Who and when, never what (T24).
        _LOGGER.info(
            "Snugboard %s settings saved by user %s through %s: revision %s, %s bytes",
            layer if owner is user else f"user {owner.id}",
            user.id,
            source,
            revision,
            checked.size,
        )
    return {
        "version": SETTINGS_VERSION,
        "revision": revision,
        "not_applied": checked.not_applied,
    }
