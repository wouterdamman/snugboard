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
