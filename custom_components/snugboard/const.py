"""Constants for the Snugboard integration."""

from pathlib import Path

DOMAIN = "snugboard"
PANEL_URL_PATH = "snugboard"
PANEL_WEBCOMPONENT = "snugboard-panel"
PANEL_TITLE = "Snugboard"
PANEL_ICON = "mdi:home"
STATIC_URL_PATH = "/snugboard_static"
MODULE_URL = f"{STATIC_URL_PATH}/snugboard-panel.js"
FRONTEND_DIR = Path(__file__).parent / "frontend"

# Settings store (contract section 5). The key is also the file name in .storage/.
STORAGE_KEY = f"{DOMAIN}.settings"
STORAGE_VERSION = 1
# Version of the settings format (contract section 4), starts at 1.
SETTINGS_VERSION = 1
