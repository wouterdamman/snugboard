"""Constants for the Snugboard integration."""

from pathlib import Path

DOMAIN = "snugboard"
PANEL_URL_PATH = "snugboard"
PANEL_WEBCOMPONENT = "snugboard-panel"
PANEL_TITLE = "Snugboard"
PANEL_ICON = "mdi:home"
STATIC_URL_PATH = "/snugboard_static"
PANEL_FILE_NAME = "snugboard-panel.js"
# Without the version: panel_files.panel_module_url adds ?v=<hash of the file> at setup.
MODULE_URL = f"{STATIC_URL_PATH}/{PANEL_FILE_NAME}"
# The build of Home Assistant for old browsers loads this one: it checks the browser first.
START_URL = f"{STATIC_URL_PATH}/snugboard-start.js"
FRONTEND_DIR = Path(__file__).parent / "frontend"

# Settings store (contract section 5). The key is also the file name in .storage/.
STORAGE_KEY = f"{DOMAIN}.settings"
STORAGE_VERSION = 1
# Version of the settings format (contract section 4), starts at 1.
SETTINGS_VERSION = 1
