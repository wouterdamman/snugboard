"""The Snugboard integration: a custom dashboard panel for Home Assistant."""

from __future__ import annotations

from datetime import datetime, timedelta

from homeassistant.auth import EVENT_USER_REMOVED
from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers.event import async_track_time_interval

from .const import (
    DOMAIN,
    FRONTEND_DIR,
    MODULE_URL,
    PANEL_ICON,
    PANEL_TITLE,
    PANEL_URL_PATH,
    PANEL_WEBCOMPONENT,
    START_URL,
    STATIC_URL_PATH,
)
from .panel_files import PanelFileError, panel_module_url
from .saving import STORE_KEY
from .services import async_register_services, async_remove_services
from .store import SettingsStore
from .websocket_api import async_register_commands

# hass.data key: static paths cannot be unregistered, so they are added once
# per Home Assistant run and survive reloads of the entry.
_STATIC_REGISTERED = f"{DOMAIN}_static_registered"
# hass.data key: websocket commands are registered once per Home Assistant run.
_COMMANDS_REGISTERED = f"{DOMAIN}_commands_registered"
# hass.data key: the actions are registered while the entry is set up.
_SERVICES_REGISTERED = f"{DOMAIN}_services_registered"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Serve the frontend files, register the Snugboard panel and the settings API."""
    # The address of the panel carries a hash of the file. Reading a file blocks, so it runs in the
    # executor; a missing file is a clear setup error, not a stack of internals.
    try:
        module_url = await hass.async_add_executor_job(panel_module_url, FRONTEND_DIR)
    except PanelFileError as err:
        raise ConfigEntryError(str(err)) from None

    data = hass.data.setdefault(DOMAIN, {})
    if not data.get(_STATIC_REGISTERED):
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL_PATH, str(FRONTEND_DIR), False)]
        )
        data[_STATIC_REGISTERED] = True

    # Every setup loads the settings from disk, so a reload keeps what was saved. A damaged file
    # does not stop the setup: the store says what is wrong and goes on.
    store = SettingsStore(hass)
    await store.async_load()
    data[STORE_KEY] = store

    async def forget_user(event: Event) -> None:
        await store.async_remove_user(event.data["user_id"])

    async def tidy(_now: datetime) -> None:
        await store.async_tidy()

    entry.async_on_unload(hass.bus.async_listen(EVENT_USER_REMOVED, forget_user))
    entry.async_on_unload(async_track_time_interval(hass, tidy, timedelta(days=1)))
    await store.async_tidy(start=True)

    if not data.get(_COMMANDS_REGISTERED):
        async_register_commands(hass)
        data[_COMMANDS_REGISTERED] = True

    if not data.get(_SERVICES_REGISTERED):
        async_register_services(hass)
        data[_SERVICES_REGISTERED] = True

    # A panel left behind by an earlier run would make registration fail.
    if frontend.async_panel_exists(hass, PANEL_URL_PATH):
        frontend.async_remove_panel(hass, PANEL_URL_PATH)

    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL_PATH,
        webcomponent_name=PANEL_WEBCOMPONENT,
        module_url=module_url,
        js_url=module_url.replace(MODULE_URL, START_URL),
        sidebar_title=PANEL_TITLE,
        sidebar_icon=PANEL_ICON,
        # The order of the house for the first draw (decision 0031). The store changes this object
        # after a save; nobody is told, because that would build every open panel again.
        config={"first": store.first},
        require_admin=False,
        handle_safe_area=True,
    )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Remove the panel and the actions so a reload does not register them twice."""
    frontend.async_remove_panel(hass, PANEL_URL_PATH)
    data = hass.data.get(DOMAIN, {})
    if data.pop(_SERVICES_REGISTERED, False):
        async_remove_services(hass)
    store = data.pop(STORE_KEY, None)
    if store is not None:
        await store.async_close()
    return True
