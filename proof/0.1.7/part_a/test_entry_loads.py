"""Part A: the Snugboard config entry sets up on the installed Home Assistant.

Uses PHACC's hass fixture and MockConfigEntry. Invented data only.
"""

from homeassistant import const as ha_const
from homeassistant.components import frontend
from homeassistant.config_entries import ConfigEntryState
from pytest_homeassistant_custom_component.common import MockConfigEntry

DOMAIN = "snugboard"
PANEL_URL_PATH = "snugboard"


async def test_snugboard_entry_loads(hass, enable_custom_integrations):
    print(f"\nHOME_ASSISTANT_VERSION={ha_const.__version__}")
    entry = MockConfigEntry(domain=DOMAIN, title="Snugboard", data={})
    entry.add_to_hass(hass)

    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()

    assert entry.state is ConfigEntryState.LOADED
    assert frontend.async_panel_exists(hass, PANEL_URL_PATH)
