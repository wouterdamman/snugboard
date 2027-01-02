"""The address of the panel needs no Home Assistant, so it runs without a container."""

from __future__ import annotations

import gzip
import hashlib
import importlib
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


def write_folder(folder: Path, **other: bytes) -> None:
    (folder / "snugboard-panel.js").write_bytes(b"panel")
    (folder / "snugboard-start.js").write_bytes(b"start")
    for name, data in other.items():
        (folder / name).write_bytes(data)


def test_every_file_has_an_address_with_the_same_hash(tmp_path: Path) -> None:
    write_folder(tmp_path)
    (tmp_path / "font-legible-OFL.txt").write_bytes(b"licence")
    found = panel_files.read_panel_files(tmp_path)
    assert re.fullmatch(r"[0-9a-f]{12}", found.version)
    for name in ("snugboard-panel.js", "snugboard-start.js", "font-legible-OFL.txt"):
        assert found.address(name) == f"/snugboard_static/{found.version}/{name}"
        assert found.find(found.version, name)[0] == (tmp_path / name).read_bytes()
    assert found.find(found.version, "snugboard-panel.js")[1] == "text/javascript"


@pytest.mark.parametrize(
    "name", ["snugboard-panel.js", "snugboard-start.js", "chunk-AAAAAAAA.js", "font-x-OFL.txt"]
)
def test_another_content_of_any_file_gives_another_address(tmp_path: Path, name: str) -> None:
    write_folder(tmp_path)
    for other in ("chunk-AAAAAAAA.js", "font-x-OFL.txt"):
        (tmp_path / other).write_bytes(b"one")
    first = panel_files.read_panel_files(tmp_path).version
    assert panel_files.read_panel_files(tmp_path).version == first
    before = (tmp_path / name).read_bytes()
    (tmp_path / name).write_bytes(b"two")
    assert panel_files.read_panel_files(tmp_path).version != first
    # Going back to the old files gives the old address.
    (tmp_path / name).write_bytes(before)
    assert panel_files.read_panel_files(tmp_path).version == first


def test_a_file_more_or_bytes_that_move_to_another_file_give_another_address(
    tmp_path: Path,
) -> None:
    write_folder(tmp_path, **{"a.js": b"12", "b.js": b"3"})
    first = panel_files.read_panel_files(tmp_path).version
    (tmp_path / "a.js").write_bytes(b"1")
    (tmp_path / "b.js").write_bytes(b"23")
    second = panel_files.read_panel_files(tmp_path).version
    (tmp_path / "c.js").write_bytes(b"4")
    assert len({first, second, panel_files.read_panel_files(tmp_path).version}) == 3


def test_an_update_on_disk_changes_nothing_until_the_files_are_read_again(tmp_path: Path) -> None:
    write_folder(tmp_path)
    running = panel_files.read_panel_files(tmp_path)
    (tmp_path / "snugboard-panel.js").write_bytes(b"newer")
    assert running.find(running.version, "snugboard-panel.js")[0] == b"panel"


def test_only_a_file_of_this_version_is_found(tmp_path: Path) -> None:
    write_folder(tmp_path)
    (tmp_path / ".gitkeep").write_bytes(b"")
    (tmp_path / "picture.png").write_bytes(b"png")
    found = panel_files.read_panel_files(tmp_path)
    assert set(found.files) == {"snugboard-panel.js", "snugboard-start.js"}
    for version, name in (
        ("0" * 12, "snugboard-panel.js"),
        (found.version, "picture.png"),
        (found.version, "../manifest.json"),
        (found.version, ""),
    ):
        assert found.find(version, name) is None


@pytest.mark.parametrize("name", ["snugboard-panel.js", "snugboard-start.js"])
def test_a_missing_file_is_a_clear_error_without_internals(tmp_path: Path, name: str) -> None:
    write_folder(tmp_path)
    (tmp_path / name).unlink()
    with pytest.raises(panel_files.PanelFileError) as caught:
        panel_files.read_panel_files(tmp_path)
    message = str(caught.value)
    assert f"frontend/{name} is missing" in message
    assert "Install Snugboard again" in message
    assert str(tmp_path) not in message
    assert caught.value.__cause__ is None


def test_an_empty_file_is_refused(tmp_path: Path) -> None:
    write_folder(tmp_path, **{"chunk-AAAAAAAA.js": b""})
    with pytest.raises(panel_files.PanelFileError, match=r"chunk-AAAAAAAA\.js is empty"):
        panel_files.read_panel_files(tmp_path)


def test_something_that_is_not_a_file_is_refused(tmp_path: Path) -> None:
    write_folder(tmp_path)
    (tmp_path / "chunk-AAAAAAAA.js").mkdir()
    with pytest.raises(panel_files.PanelFileError, match="cannot be read"):
        panel_files.read_panel_files(tmp_path)


def test_every_kind_of_file_that_the_build_may_make_is_served() -> None:
    """The build refuses every other name (SHIPPED_NAME), so nothing is in the folder unserved."""
    text = (_COMPONENT.parents[1] / "scripts/build-lib.mjs").read_text()
    pattern = text.split("export const SHIPPED_NAME =")[1].split(";")[0]
    endings = {f".{end}" for end in re.findall(r"\\\.([a-z0-9]+)", pattern)}
    assert endings == set(panel_files.CONTENT_TYPES)


def test_the_setup_reads_the_files_in_the_executor() -> None:
    """The one place that calls it must not do so on the event loop (checked in the source)."""
    source = (_COMPONENT / "__init__.py").read_text()
    assert "await hass.async_add_executor_job(read_panel_files, FRONTEND_DIR)" in source
    assert "ConfigEntryError" in source


def test_a_compressed_copy_holds_the_same_and_changes_no_address(tmp_path: Path) -> None:
    long = b"const a = 1;" * 200
    write_folder(tmp_path, **{"chunk-AAAAAAAA.js": long, "font-x-OFL.txt": long})
    (tmp_path / "font-AAAAAAAA.woff2").write_bytes(long)
    found = panel_files.read_panel_files(tmp_path)
    # Not the font, and not a file that gzip makes larger.
    assert set(found.packed) == {"chunk-AAAAAAAA.js", "font-x-OFL.txt"}
    for name, packed in found.packed.items():
        assert gzip.decompress(packed) == found.files[name]
        assert len(packed) < len(found.files[name])
    # The address is of the plain bytes.
    digest = hashlib.sha256()
    for name in sorted(found.files):
        digest.update(f"{name}\n{len(found.files[name])}\n".encode())
        digest.update(found.files[name])
    assert digest.hexdigest().startswith(found.version)


@pytest.mark.parametrize(
    "headers",
    [
        ["gzip"],
        ["gzip, deflate, br, zstd"],
        ["br;q=1.0, GZip ; q=0.5"],
        ["*"],
        ["identity", "gzip"],
        ["x-gzip"],
        ["br;q=0, *;q=0.1"],
    ],
)
def test_who_accepts_gzip(headers: list[str]) -> None:
    assert panel_files.accepts_gzip(headers)


@pytest.mark.parametrize(
    "headers",
    [
        [],
        [""],
        ["identity"],
        ["br, deflate"],
        ["gzip;q=0"],
        ["gzip; Q=0.000"],
        ["*;q=0"],
        ["gzip;q=0, *"],
        ["gzip, gzip;q=0"],
        ["gzip;q=nan"],
        ["gzip;q=yes"],
        ["gzip;q=-1"],
        ["gzip;q=2"],
        ["not-gzip"],
        ["gzipped"],
        [";;;,,,=q"],
    ],
)
def test_who_does_not_accept_gzip_or_is_not_clear(headers: list[str]) -> None:
    assert not panel_files.accepts_gzip(headers)
