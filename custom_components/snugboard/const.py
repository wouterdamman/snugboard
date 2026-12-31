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

# Settings store (contract 2.1, section 5). The key is also the file name in .storage/.
STORAGE_KEY = f"{DOMAIN}.settings"
# One number for the format of the settings, the file and the answers. Every change of the format,
# also a new key, raises it and adds a migration in layout.py.
SETTINGS_VERSION = 6
