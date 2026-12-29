"""The address of the panel needs no Home Assistant, so it runs without a container."""

from __future__ import annotations

import hashlib
import importlib
import os
import re
import sys
import types
from pathlib import Path

import pytest

_COMPONENT = Path(__file__).resolve().parents[2] / "custom_components/snugboard"
# A stand-in parent package: importing the real one would import Home Assistant.
_PACKAGE = "snugboard_panel_files_under_test"
_parent = types.ModuleType(_PACKAGE)
_parent.__path__ = [str(_COMPONENT)]
sys.modules[_PACKAGE] = _parent
panel_files = importlib.import_module(f"{_PACKAGE}.panel_files")
const = importlib.import_module(f"{_PACKAGE}.const")


def write_panel(folder: Path, data: bytes) -> str:
    (folder / "snugboard-panel.js").write_bytes(data)
    return hashlib.sha256(data).hexdigest()[:12]


def test_the_address_ends_in_the_first_12_hex_characters_of_the_hash(tmp_path: Path) -> None:
    expected = write_panel(tmp_path, b"export const a = 1;\n")
    url = panel_files.panel_module_url(tmp_path)
    assert url == f"/snugboard_static/snugboard-panel.js?v={expected}"
    assert re.fullmatch(r"/snugboard_static/snugboard-panel\.js\?v=[0-9a-f]{12}", url)


def test_another_file_gives_another_address_and_the_same_file_the_same(tmp_path: Path) -> None:
    write_panel(tmp_path, b"one")
    first = panel_files.panel_module_url(tmp_path)
    assert panel_files.panel_module_url(tmp_path) == first
    write_panel(tmp_path, b"two")
    assert panel_files.panel_module_url(tmp_path) != first


def test_a_file_bigger_than_one_read_is_hashed_whole(tmp_path: Path) -> None:
    data = os.urandom(3 * 1024 * 1024 + 17)
    expected = write_panel(tmp_path, data)
    assert panel_files.panel_version(tmp_path) == expected


def test_the_chunks_do_not_change_the_address(tmp_path: Path) -> None:
    expected = write_panel(tmp_path, b"panel")
    (tmp_path / "chunk-AAAAAAAA.js").write_bytes(b"chunk")
    assert panel_files.panel_version(tmp_path) == expected


def test_a_missing_file_is_a_clear_error_without_internals(tmp_path: Path) -> None:
    with pytest.raises(panel_files.PanelFileError) as caught:
        panel_files.panel_module_url(tmp_path)
    message = str(caught.value)
    assert "frontend/snugboard-panel.js is missing" in message
    assert "Install Snugboard again" in message
    assert str(tmp_path) not in message
    assert caught.value.__cause__ is None


def test_an_empty_file_is_refused(tmp_path: Path) -> None:
    write_panel(tmp_path, b"")
    with pytest.raises(panel_files.PanelFileError, match="is empty"):
        panel_files.panel_module_url(tmp_path)


def test_something_that_is_not_a_file_is_refused(tmp_path: Path) -> None:
    (tmp_path / "snugboard-panel.js").mkdir()
    with pytest.raises(panel_files.PanelFileError, match="cannot be read"):
        panel_files.panel_module_url(tmp_path)


def test_the_setup_reads_the_file_in_the_executor() -> None:
    """The one place that calls it must not do so on the event loop (checked in the source)."""
    source = (_COMPONENT / "__init__.py").read_text()
    assert "await hass.async_add_executor_job(panel_module_url, FRONTEND_DIR)" in source
    assert "ConfigEntryError" in source
    assert const.MODULE_URL == "/snugboard_static/snugboard-panel.js"
