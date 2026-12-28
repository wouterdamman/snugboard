"""Settings validation needs no Home Assistant, so it runs without a container."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

# Load the module by path: importing the package would import Home Assistant.
_PATH = Path(__file__).resolve().parents[2] / "custom_components/snugboard/validation.py"
_SPEC = importlib.util.spec_from_file_location("snugboard_validation", _PATH)
assert _SPEC is not None
assert _SPEC.loader is not None
validation = importlib.util.module_from_spec(_SPEC)
sys.modules["snugboard_validation"] = validation
_SPEC.loader.exec_module(validation)

validate_settings = validation.validate_settings


def codes(settings: object, layer: str = "user") -> list[tuple[str, str]]:
    return [(e["path"], e["code"]) for e in validate_settings(layer, settings)]


def test_empty_settings_are_valid() -> None:
    assert validate_settings("house", {}) == []


def test_valid_settings() -> None:
    assert validate_settings("user", {"theme": "white", "text_scale": 120}) == []


def test_settings_must_be_an_object() -> None:
    assert codes([]) == [("", "wrong_type")]
    assert codes("black") == [("", "wrong_type")]


def test_unknown_key_names_its_path() -> None:
    assert codes({"user_id": "x"}) == [("/user_id", "unknown_key")]


def test_unknown_key_path_is_escaped_as_json_pointer() -> None:
    assert codes({"a/b": 1, "c~d": 1}) == [("/a~1b", "unknown_key"), ("/c~0d", "unknown_key")]


def test_theme_must_be_one_of_the_themes() -> None:
    assert codes({"theme": "neon"}) == [("/theme", "not_one_of")]
    assert codes({"theme": 3}) == [("/theme", "wrong_type")]


def test_text_scale_range_and_type() -> None:
    assert codes({"text_scale": 79}) == [("/text_scale", "out_of_range")]
    assert codes({"text_scale": 201}) == [("/text_scale", "out_of_range")]
    assert codes({"text_scale": 80}) == []
    assert codes({"text_scale": 200}) == []
    assert codes({"text_scale": True}) == [("/text_scale", "wrong_type")]
    assert codes({"text_scale": 1.5}) == [("/text_scale", "wrong_type")]


def test_every_problem_is_reported() -> None:
    assert len(codes({"theme": "neon", "text_scale": 5, "x": 1})) == 3
