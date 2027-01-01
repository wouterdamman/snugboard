"""Serves the files of the panel (contract 1.9, section 7)."""

from __future__ import annotations

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant

from .const import STATIC_URL_PATH
from .panel_files import PanelFiles

# hass.data key: the files that the running integration read at its start.
PANEL_FILES_KEY = "panel_files"
# As long as Home Assistant lets a browser keep its own files: 31 days.
CACHE_HEADER = "public, max-age=2678400"


class PanelFilesView(HomeAssistantView):
    """The files of the running version, under an address with the hash of all of them.

    Without a login, as Home Assistant serves every panel: there is nothing of a home in them. The
    name is only looked up in what was read at the start, so no path leads to another file.
    """

    url = f"{STATIC_URL_PATH}/{{version}}/{{name}}"
    name = "snugboard:files"
    requires_auth = False

    def __init__(self, hass: HomeAssistant, domain: str) -> None:
        """Look the files up at every request: a reload of the integration reads them again."""
        self._data = hass.data[domain]

    async def get(self, request: web.Request, version: str, name: str) -> web.Response:
        """A file of this version, which a browser may keep. Anything else is not there."""
        files: PanelFiles = self._data[PANEL_FILES_KEY]
        found = files.find(version, name)
        if found is None:
            # Never kept: after going back to an older version this address can exist again.
            return web.Response(status=404, headers={"Cache-Control": "no-store"})
        body, content_type = found
        return web.Response(
            body=body,
            content_type=content_type,
            charset=None if content_type.startswith("font/") else "utf-8",
            headers={"Cache-Control": CACHE_HEADER, "X-Content-Type-Options": "nosniff"},
        )
