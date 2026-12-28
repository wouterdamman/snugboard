"""WebSocket commands of the Snugboard settings (contract 0.1, section 4).

The user is always `connection.user`. No message field names a user, and every
message schema rejects extra keys, so a `user_id` sent by a client is refused.
"""

from __future__ import annotations

from typing import Any, Final

import probatio

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from .const import DOMAIN, SETTINGS_VERSION
from .store import SettingsStore
from .validation import LAYERS, SettingsError, validate_settings

ERR_INVALID_SETTINGS: Final = "invalid_settings"
STORE_KEY: Final = "store"


def _get_store(hass: HomeAssistant) -> SettingsStore:
    store = hass.data.get(DOMAIN, {}).get(STORE_KEY)
    if store is None:
        raise HomeAssistantError("Snugboard is not set up.")
    return store


def _snapshot(store: SettingsStore, user_id: str) -> dict[str, Any]:
    house, user = store.get(user_id)
    return {"version": SETTINGS_VERSION, "house": house, "user": user}


def _send_invalid(
    connection: websocket_api.ActiveConnection,
    msg_id: int,
    errors: list[SettingsError],
) -> None:
    """Refuse the settings. The error carries the full list of problems."""
    response = websocket_api.error_message(
        msg_id,
        ERR_INVALID_SETTINGS,
        "Settings are not valid. Nothing was stored.",
    )
    response["error"]["errors"] = errors
    connection.send_message(response)


async def _async_save(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    layer: str,
) -> None:
    """Validate, then store the layer of the calling user or the house."""
    settings = msg["settings"]
    errors = validate_settings(layer, settings)
    if errors:
        _send_invalid(connection, msg["id"], errors)
        return

    store = _get_store(hass)
    if layer == "house":
        await store.async_save_house(settings)
    else:
        await store.async_save_user(connection.user.id, settings)
    connection.send_result(msg["id"], {"version": SETTINGS_VERSION})


@websocket_api.websocket_command({probatio.Required("type"): "snugboard/settings/get"})
def ws_get(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return the house layer and the layer of the calling user."""
    connection.send_result(msg["id"], _snapshot(_get_store(hass), connection.user.id))


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "snugboard/settings/save_user",
        probatio.Required("settings"): dict,
    }
)
@websocket_api.async_response
async def ws_save_user(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Store the settings as the layer of the calling user."""
    await _async_save(hass, connection, msg, "user")


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "snugboard/settings/save_house",
        probatio.Required("settings"): dict,
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save_house(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Store the settings as the house layer. Administrators only."""
    await _async_save(hass, connection, msg, "house")


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "snugboard/settings/validate",
        probatio.Required("layer"): str,
        probatio.Required("settings"): dict,
    }
)
def ws_validate(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Report the problems in the settings. Nothing is stored."""
    layer = msg["layer"]
    if layer not in LAYERS:
        connection.send_error(
            msg["id"],
            websocket_api.ERR_INVALID_FORMAT,
            "layer must be house or user.",
        )
        return
    errors = validate_settings(layer, msg["settings"])
    connection.send_result(msg["id"], {"valid": not errors, "errors": errors})


@websocket_api.websocket_command(
    {probatio.Required("type"): "snugboard/settings/subscribe"}
)
def ws_subscribe(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Send the house layer and the calling user's layer now and after each save."""
    store = _get_store(hass)
    user_id = connection.user.id
    msg_id = msg["id"]

    def send_snapshot() -> None:
        connection.send_event(msg_id, _snapshot(store, user_id))

    connection.subscriptions[msg_id] = store.async_subscribe(send_snapshot)
    send_snapshot()
    connection.send_result(msg_id)


COMMANDS: Final = (
    ws_get,
    ws_save_user,
    ws_save_house,
    ws_validate,
    ws_subscribe,
)


def async_register_commands(hass: HomeAssistant) -> None:
    """Register the five commands. Call once per Home Assistant run."""
    for command in COMMANDS:
        websocket_api.async_register_command(hass, command)
