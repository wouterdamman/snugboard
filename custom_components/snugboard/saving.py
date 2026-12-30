"""The one way in for every save (contract 2.1, section 4): who, how often, what, then the store.

The WebSocket commands and the actions both come through here, so no route can skip a check.
"""

from __future__ import annotations

import logging
import time
from typing import Any, Final

from homeassistant.auth.models import User
from homeassistant.core import HomeAssistant

from .const import DOMAIN, SETTINGS_VERSION
from .store import SaveError, SettingsStore
from .validation import check_settings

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


def read_settings(hass: HomeAssistant, user: User, known: Any = None) -> dict[str, Any]:
    """The answer of `get`: only what this user may see, and never the layer of somebody else."""
    store = get_store(hass)
    revisions = store.revisions(user.id)
    answer = {"version": SETTINGS_VERSION, "revisions": revisions, "problem": store.problem}
    if known == revisions:
        return {**answer, "unchanged": True}
    return {
        **answer,
        **store.settings(user.id),
        "may_save_house": store.problem is None and refusal(user, "house") is None,
    }


async def async_save_settings(
    hass: HomeAssistant,
    user: User | None,
    layer: str,
    settings: Any,
    base_revision: int,
    *,
    source: str,
    weaker: list[str] | None = None,
) -> dict[str, Any]:
    """Save one layer for `user`. Raises SaveError, and then nothing was stored."""
    reason = refusal(user, layer)
    if user is None or reason is not None:
        raise SaveError("unauthorized", reason or "")
    store = get_store(hass)
    _keep_pace(hass, user.id)
    checked = check_settings(layer, settings)
    if checked.errors:
        raise SaveError(
            "invalid_settings",
            "Settings are not valid. Nothing was stored.",
            errors=checked.errors,
        )
    revision = await store.async_save(layer, user.id, checked.settings, base_revision, weaker)
    if layer != "user" and revision != base_revision:
        # Who and when, never what (T24).
        _LOGGER.info(
            "Snugboard %s settings saved by user %s through %s: revision %s, %s bytes",
            layer,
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
