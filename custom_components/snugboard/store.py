"""Persistent settings of Snugboard: one house layer and one layer per user.

Layout on disk (contract section 5), inside the Home Assistant Store envelope:
    { "version": 1, "house": {...}, "users": { "<user id>": {...} } }

The user id always comes from the connection (`connection.user.id`) in the
callers. This module never takes a user id from a message.
"""

from __future__ import annotations

import copy
from collections.abc import Callable
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import STORAGE_KEY, STORAGE_VERSION


def _empty() -> dict[str, Any]:
    return {"version": STORAGE_VERSION, "house": {}, "users": {}}


class SettingsStore:
    """Holds the settings, writes them to disk and tells listeners about changes."""

    def __init__(self, hass: HomeAssistant) -> None:
        """Create the store. Call async_load before use."""
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._data: dict[str, Any] = _empty()
        self._listeners: list[Callable[[], None]] = []
        # In memory only, counts saves since this store was loaded.
        self.revision = 0

    async def async_load(self) -> None:
        """Load the settings from disk. A missing file means empty layers."""
        stored = await self._store.async_load()
        if stored is None:
            return
        self._data = {
            "version": STORAGE_VERSION,
            "house": dict(stored.get("house") or {}),
            "users": dict(stored.get("users") or {}),
        }

    def get(self, user_id: str) -> tuple[dict[str, Any], dict[str, Any]]:
        """Return (house layer, layer of user_id). Empty dicts when not set."""
        house = copy.deepcopy(self._data["house"])
        user = copy.deepcopy(self._data["users"].get(user_id, {}))
        return house, user

    async def async_save_user(self, user_id: str, settings: dict[str, Any]) -> None:
        """Replace the layer of one user and write to disk."""
        self._data["users"][user_id] = copy.deepcopy(settings)
        await self._async_commit()

    async def async_save_house(self, settings: dict[str, Any]) -> None:
        """Replace the house layer and write to disk. Callers check admin rights."""
        self._data["house"] = copy.deepcopy(settings)
        await self._async_commit()

    async def _async_commit(self) -> None:
        self.revision += 1
        await self._store.async_save(copy.deepcopy(self._data))
        for listener in list(self._listeners):
            listener()

    def async_subscribe(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Call listener after every save. Returns the function that unsubscribes."""
        self._listeners.append(listener)

        def unsubscribe() -> None:
            if listener in self._listeners:
                self._listeners.remove(listener)

        return unsubscribe

    def async_close(self) -> None:
        """Drop all listeners. Called when the integration unloads."""
        self._listeners.clear()
