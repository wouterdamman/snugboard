"""Snugboard actions for AI agents (contract 2.1, section 4).

The caller uses its own Home Assistant access. The acting user is `call.context.user_id`. Nothing in
this module reads, stores, logs or forwards a token or an Authorization header. No action writes the
safety settings (decision 0029).
"""

from __future__ import annotations

from typing import Any, Final

import probatio
from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse, callback
from homeassistant.exceptions import ServiceValidationError

from .const import DOMAIN
from .saving import async_save_settings, async_whose_layer, check, read_settings
from .store import SaveError
from .validation import LAYERS, SettingsError

SERVICE_GET: Final = "get_settings"
SERVICE_VALIDATE: Final = "validate_settings"
SERVICE_SAVE: Final = "save_settings"
SERVICE_NAMES: Final = (SERVICE_GET, SERVICE_VALIDATE, SERVICE_SAVE)

ATTR_LAYER: Final = "layer"
ATTR_SETTINGS: Final = "settings"
ATTR_BASE_REVISION: Final = "base_revision"
ATTR_USER_ID: Final = "user_id"

# Unknown fields are refused by every schema.
GET_SCHEMA: Final = probatio.Schema(
    {probatio.Optional(ATTR_USER_ID): str}, extra=probatio.PREVENT_EXTRA
)
VALIDATE_SCHEMA: Final = probatio.Schema(
    {
        probatio.Required(ATTR_LAYER): probatio.In(LAYERS),
        probatio.Required(ATTR_SETTINGS): dict,
    },
    extra=probatio.PREVENT_EXTRA,
)
SAVE_SCHEMA: Final = probatio.Schema(
    {
        probatio.Required(ATTR_LAYER): probatio.In(("house", "user")),
        probatio.Required(ATTR_SETTINGS): dict,
        probatio.Required(ATTR_BASE_REVISION): int,
        probatio.Optional(ATTR_USER_ID): str,
    },
    extra=probatio.PREVENT_EXTRA,
)


def format_errors(errors: list[SettingsError]) -> str:
    """One line per problem: '<path>: <message>'. The root path is shown as '(root)'."""
    return "\n".join(f"{error['path'] or '(root)'}: {error['message']}" for error in errors)


def _refused(error: SaveError) -> ServiceValidationError:
    """Say it as text that starts with the code.

    Not Unauthorized: over REST that answers 401, and Home Assistant counts a 401 as a failed login.
    With login_attempts_threshold set, a few refused writes would ban the address, the owner's
    included (fact F11). A validation error answers 400.
    """
    text = f"{error.code}: {error.message}"
    if "errors" in error.more:
        text += "\n" + format_errors(error.more["errors"])
    if "revision" in error.more:
        text += f" The revision is now {error.more['revision']}."
    return ServiceValidationError(text)


async def _async_get(call: ServiceCall) -> dict[str, Any]:
    """Return what the acting user can see."""
    user_id = call.context.user_id
    user = await call.hass.auth.async_get_user(user_id) if user_id else None
    if user is None or not user.is_active:
        raise ServiceValidationError(
            "unauthorized: Reading settings needs a user. A call without a user (automation or "
            "script) is refused."
        )
    try:
        owner = await async_whose_layer(call.hass, user, call.data.get(ATTR_USER_ID))
        answer = read_settings(call.hass, owner)
        if owner is not user:
            # What this caller may do, not the other person.
            answer["may_save_house"] = answer["problem"] is None
        return answer
    except SaveError as error:
        raise _refused(error) from None


async def _async_validate(call: ServiceCall) -> dict[str, Any]:
    """Report the problems in the settings. Nothing is stored."""
    return check(call.hass, call.data[ATTR_LAYER], call.data[ATTR_SETTINGS])


async def _async_save(call: ServiceCall) -> dict[str, Any]:
    """Store the settings as the layer of the acting user, or as the house layer."""
    user_id = call.context.user_id
    # Checked in saving.py, not by an admin-service helper: that helper lets calls without a user
    # through, and this rule refuses them (decision 0009).
    user = await call.hass.auth.async_get_user(user_id) if user_id else None
    try:
        return await async_save_settings(
            call.hass,
            user,
            call.data[ATTR_LAYER],
            call.data[ATTR_SETTINGS],
            call.data[ATTR_BASE_REVISION],
            source="action",
            user_id=call.data.get(ATTR_USER_ID),
        )
    except SaveError as error:
        raise _refused(error) from None


@callback
def async_register_services(hass: HomeAssistant) -> None:
    """Register the actions. Call only while they are not registered."""
    only, optional = SupportsResponse.ONLY, SupportsResponse.OPTIONAL
    for name, handler, schema, response in (
        (SERVICE_GET, _async_get, GET_SCHEMA, only),
        (SERVICE_VALIDATE, _async_validate, VALIDATE_SCHEMA, only),
        (SERVICE_SAVE, _async_save, SAVE_SCHEMA, optional),
    ):
        hass.services.async_register(
            DOMAIN, name, handler, schema=schema, supports_response=response
        )


@callback
def async_remove_services(hass: HomeAssistant) -> None:
    """Remove the actions. Call only while they are registered."""
    for name in SERVICE_NAMES:
        hass.services.async_remove(DOMAIN, name)
