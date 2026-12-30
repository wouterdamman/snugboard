"""WebSocket commands of the Snugboard settings (contract 2.1, section 4).

The user is always `connection.user`. No message field names a user, and every
message schema rejects extra keys, so a `user_id` sent by a client is refused.
"""

from __future__ import annotations

from typing import Any, Final

import probatio
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

from .saving import async_save_settings, read_settings
from .store import SaveError
from .validation import LAYERS, check_settings

_SAVE: Final = {probatio.Required("settings"): dict, probatio.Required("base_revision"): int}


def _refuse(
    connection: websocket_api.ActiveConnection, msg: dict[str, Any], error: SaveError
) -> None:
    """Send the code, our own words, and what belongs to the code, such as the list of errors."""
    response = websocket_api.error_message(msg["id"], error.code, error.message)
    response["error"].update(error.more)
    connection.send_message(response)


async def _async_save(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
    layer: str,
) -> None:
    try:
        answer = await async_save_settings(
            hass,
            connection.user,
            layer,
            msg["settings"],
            msg["base_revision"],
            source="websocket",
            weaker=msg.get("weaker"),
        )
    except SaveError as error:
        _refuse(connection, msg, error)
        return
    connection.send_result(msg["id"], answer)


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "snugboard/settings/get",
        probatio.Optional("known"): dict,
    }
)
def ws_get(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Return everything the calling user can see, or only that nothing changed."""
    try:
        answer = read_settings(hass, connection.user, msg.get("known"))
    except SaveError as error:
        _refuse(connection, msg, error)
        return
    connection.send_result(msg["id"], answer)


@websocket_api.websocket_command(
    {probatio.Required("type"): "snugboard/settings/save_user", **_SAVE}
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
    {probatio.Required("type"): "snugboard/settings/save_house", **_SAVE}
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
        probatio.Required("type"): "snugboard/settings/save_safety",
        **_SAVE,
        probatio.Optional("weaker"): [str],
    }
)
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save_safety(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Store the safety settings. Administrators only, and never through an action."""
    await _async_save(hass, connection, msg, "safety")


@websocket_api.websocket_command(
    {
        probatio.Required("type"): "snugboard/settings/validate",
        probatio.Required("layer"): probatio.In(LAYERS),
        probatio.Required("settings"): dict,
    }
)
def ws_validate(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Report the problems in the settings. Nothing is stored."""
    checked = check_settings(msg["layer"], msg["settings"])
    connection.send_result(
        msg["id"],
        {
            "valid": not checked.errors,
            "errors": checked.errors,
            "not_applied": checked.not_applied,
        },
    )


COMMANDS: Final = (ws_get, ws_save_user, ws_save_house, ws_save_safety, ws_validate)


def async_register_commands(hass: HomeAssistant) -> None:
    """Register the commands. Call once per Home Assistant run."""
    for command in COMMANDS:
        websocket_api.async_register_command(hass, command)
