"""Snugboard actions for AI agents and automations (contract 0.1, section 6).

The caller uses its own Home Assistant access. The acting user is
`call.context.user_id`. Nothing in this module reads, stores, logs or forwards
a token or an Authorization header.
"""

from __future__ import annotations

from typing import Any, Final

import probatio
from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from .const import DOMAIN, SETTINGS_VERSION
from .store import SettingsStore
from .validation import LAYERS, SettingsError, validate_settings
from .websocket_api import STORE_KEY

SERVICE_VALIDATE: Final = "validate_settings"
SERVICE_SAVE: Final = "save_settings"
SERVICE_NAMES: Final = (SERVICE_VALIDATE, SERVICE_SAVE)

ATTR_LAYER: Final = "layer"
ATTR_SETTINGS: Final = "settings"

# Unknown fields (for example user_id) are refused by the schema.
SERVICE_SCHEMA: Final = probatio.Schema(
    {
        probatio.Required(ATTR_LAYER): probatio.In(LAYERS),
        probatio.Required(ATTR_SETTINGS): dict,
    },
    extra=probatio.PREVENT_EXTRA,
)


def _get_store(hass: HomeAssistant) -> SettingsStore:
    store = hass.data.get(DOMAIN, {}).get(STORE_KEY)
    if store is None:
        raise HomeAssistantError("Snugboard is not set up.")
    return store


def format_errors(errors: list[SettingsError]) -> str:
    """One line per problem: '<path>: <message>'. The root path is shown as '(root)'."""
    return "\n".join(f"{error['path'] or '(root)'}: {error['message']}" for error in errors)


async def _async_validate(call: ServiceCall) -> dict[str, Any]:
    """Report the problems in the settings. Nothing is stored."""
    errors = validate_settings(call.data[ATTR_LAYER], call.data[ATTR_SETTINGS])
    return {"valid": not errors, "errors": errors}


async def _async_save(call: ServiceCall) -> dict[str, Any]:
    """Store the settings as the layer of the acting user, or as the house layer."""
    layer: str = call.data[ATTR_LAYER]
    settings: dict[str, Any] = call.data[ATTR_SETTINGS]
    user_id = call.context.user_id

    # Checked here, not by an admin-service helper: that helper lets calls
    # without a user through, and this rule refuses them (decision 0009).
    user = await call.hass.auth.async_get_user(user_id) if user_id else None
    if user is None:
        raise ServiceValidationError(
            f"The {layer} layer needs a user. A call without a user (automation "
            "or script) is refused, and so is a user that no longer exists."
        )
    if not user.is_active:
        raise ServiceValidationError("This user is not active.")
    if layer == "house" and not user.is_admin:
        # Not Unauthorized: over REST that answers 401, and Home Assistant counts a 401 as a
        # failed login. With login_attempts_threshold set, a few refused writes would ban the
        # address, the owner's included (fact F11). A validation error answers 400.
        raise ServiceValidationError("Only an administrator can change the house layer.")

    errors = validate_settings(layer, settings)
    if errors:
        raise ServiceValidationError(format_errors(errors))

    store = _get_store(call.hass)
    if layer == "house":
        await store.async_save_house(settings)
    else:
        await store.async_save_user(user.id, settings)
    return {"version": SETTINGS_VERSION}


@callback
def async_register_services(hass: HomeAssistant) -> None:
    """Register the two actions. Call once per Home Assistant run."""
    hass.services.async_register(
        DOMAIN,
        SERVICE_VALIDATE,
        _async_validate,
        schema=SERVICE_SCHEMA,
        supports_response=SupportsResponse.ONLY,
    )
    hass.services.async_register(
        DOMAIN,
        SERVICE_SAVE,
        _async_save,
        schema=SERVICE_SCHEMA,
        supports_response=SupportsResponse.OPTIONAL,
    )


@callback
def async_remove_services(hass: HomeAssistant) -> None:
    """Remove the two actions. Call only while they are registered."""
    for name in SERVICE_NAMES:
        hass.services.async_remove(DOMAIN, name)
