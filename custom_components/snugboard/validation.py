"""Validation of Snugboard settings.

One function, hand-written for the 0.1 proof. Later phases replace it with the
JSON Schema in `schema/`. No third-party package is used.
"""

from __future__ import annotations

from typing import Any, Final, TypedDict

THEMES: Final = ("black", "grey", "white", "pastel")
TEXT_SCALE_MIN: Final = 80
TEXT_SCALE_MAX: Final = 200
KNOWN_KEYS: Final = ("theme", "text_scale")
LAYERS: Final = ("house", "user")


class SettingsError(TypedDict):
    """One problem in submitted settings. `path` is a JSON pointer."""

    path: str
    code: str
    message: str


def _error(path: str, code: str, message: str) -> SettingsError:
    return {"path": path, "code": code, "message": message}


def _pointer(key: str) -> str:
    """Escape one object key as a JSON pointer segment (RFC 6901)."""
    return "/" + key.replace("~", "~0").replace("/", "~1")


def validate_settings(layer: str, settings: Any) -> list[SettingsError]:
    """Return every problem in `settings`; an empty list means valid.

    `layer` is "house" or "user". The 0.1 proof uses one schema for both layers.
    Nothing is stored here: callers store only when the list is empty.
    """
    del layer  # one schema for both layers in 0.1
    if not isinstance(settings, dict):
        return [_error("", "wrong_type", "Settings must be an object.")]

    errors: list[SettingsError] = []
    for key in settings:
        if key not in KNOWN_KEYS:
            errors.append(
                _error(_pointer(str(key)), "unknown_key", f"{key} is not a setting.")
            )

    if "theme" in settings:
        theme = settings["theme"]
        if not isinstance(theme, str):
            errors.append(_error("/theme", "wrong_type", "theme must be a string."))
        elif theme not in THEMES:
            allowed = ", ".join(THEMES)
            errors.append(
                _error("/theme", "not_one_of", f"theme must be one of: {allowed}.")
            )

    if "text_scale" in settings:
        scale = settings["text_scale"]
        if isinstance(scale, bool) or not isinstance(scale, int):
            errors.append(
                _error("/text_scale", "wrong_type", "text_scale must be a whole number.")
            )
        elif not TEXT_SCALE_MIN <= scale <= TEXT_SCALE_MAX:
            errors.append(
                _error(
                    "/text_scale",
                    "out_of_range",
                    f"text_scale must be from {TEXT_SCALE_MIN} to {TEXT_SCALE_MAX}, "
                    f"got {scale}.",
                )
            )
    return errors
