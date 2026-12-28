"""Config flow for Snugboard."""

from __future__ import annotations

from typing import Any, override

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult

from .const import DOMAIN


class SnugboardConfigFlow(ConfigFlow, domain=DOMAIN):
    """Single-step flow that creates the one Snugboard entry."""

    VERSION = 1

    @override
    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Create the entry; Home Assistant enforces a single instance."""
        if user_input is not None:
            return self.async_create_entry(title="Snugboard", data={})

        return self.async_show_form(step_id="user")
