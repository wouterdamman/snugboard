"""The install script (0.7.1): scripts/install-private.py.

Every refusal has a red case, and each refused run proves that the config folder is byte for
byte the same afterwards. Interruptions are tested at every step, with an injected failure, an
injected crash (the process "dies" without any cleanup) and one real SIGKILL. No container and
no Home Assistant: the target is a temporary folder with invented content.
"""

from __future__ import annotations

import contextlib
import fcntl
import hashlib
import importlib.util
import io
import json
import os
import shutil
import signal
import stat
import struct
import subprocess
import sys
import time
import zlib
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest

REPO = Path(__file__).resolve().parents[2]
SCRIPT = REPO / "scripts" / "install-private.py"
_SPEC = importlib.util.spec_from_file_location("snugboard_install_private", SCRIPT)
assert _SPEC is not None
assert _SPEC.loader is not None
mod: Any = importlib.util.module_from_spec(_SPEC)
sys.modules["snugboard_install_private"] = mod
_SPEC.loader.exec_module(mod)

Snapshot = dict[str, tuple[Any, ...]]


# ----------------------------------------------------------------------------------------------
# Building packages (the same layout as scripts/package-lib.mjs: stored entries, sorted, info last)
# ----------------------------------------------------------------------------------------------


@dataclass
class Entry:
    name: str
    data: bytes
    flags: int = 0x0800
    method: int = 0
    mode: int = 0o100644
    local_name: str | None = None
    crc: int | None = None
    usize: int | None = None
    lho: int | None = None


def make_files(version: str, marker: str = "") -> dict[str, bytes]:
    manifest = {"domain": "snugboard", "name": "Snugboard", "version": version}
    return {
        "LICENSE": b"invented licence text\n",
        "__init__.py": f"# invented integration {version} {marker}\n".encode(),
        "frontend/snugboard-panel.js": (f"// bundle {version}\n" + "x" * 3000).encode(),
        "manifest.json": (json.dumps(manifest, indent=2) + "\n").encode(),
        "translations/en.json": b"{}\n",
    }


def make_info(files: dict[str, bytes], version: str) -> bytes:
    info = {
        "name": "snugboard",
        "version": version,
        "files": [
            {"path": p, "bytes": len(d), "sha256": hashlib.sha256(d).hexdigest()}
            for p, d in sorted(files.items())
        ],
    }
    return (json.dumps(info, indent=2) + "\n").encode()


def package_entries(version: str = "1.0.0", marker: str = "") -> list[Entry]:
    files = make_files(version, marker)
    entries = [Entry(p, d) for p, d in sorted(files.items())]
    entries.append(Entry("package-info.json", make_info(files, version)))
    return entries


def build_zip(entries: list[Entry], comment: bytes = b"", trailing: bytes = b"") -> bytes:
    locals_: list[bytes] = []
    centrals: list[bytes] = []
    offset = 0
    for e in entries:
        name = e.name.encode()
        local_name = (e.local_name if e.local_name is not None else e.name).encode()
        if e.method == 8:
            comp = zlib.compressobj(9, zlib.DEFLATED, -15)
            payload = comp.compress(e.data) + comp.flush()
        else:
            payload = e.data
        crc = e.crc if e.crc is not None else zlib.crc32(e.data) & 0xFFFFFFFF
        usize = e.usize if e.usize is not None else len(e.data)
        csize = len(payload)
        local = (
            struct.pack(
                "<IHHHHHIIIHH",
                0x04034B50,
                20,
                e.flags,
                e.method,
                0,
                0x21,
                crc,
                csize,
                usize,
                len(local_name),
                0,
            )
            + local_name
            + payload
        )
        centrals.append(
            struct.pack(
                "<IHHHHHHIIIHHHHHII",
                0x02014B50,
                0x031E,
                20,
                e.flags,
                e.method,
                0,
                0x21,
                crc,
                csize,
                usize,
                len(name),
                0,
                0,
                0,
                0,
                (e.mode << 16) & 0xFFFFFFFF,
                offset if e.lho is None else e.lho,
            )
            + name
        )
        locals_.append(local)
        offset += len(local)
    central = b"".join(centrals)
    end = struct.pack(
        "<IHHHHIIH",
        0x06054B50,
        0,
        0,
        len(entries),
        len(entries),
        len(central),
        offset,
        len(comment),
    )
    return b"".join(locals_) + central + end + comment + trailing


def sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


@dataclass
class Pkg:
    path: Path
    sha: str
    version: str


def write_pkg(folder: Path, data: bytes, name: str, version: str = "?") -> Pkg:
    path = folder / name
    path.write_bytes(data)
    return Pkg(path, sha(data), version)


@pytest.fixture(scope="session")
def pkgs(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Pkg]:
    folder = tmp_path_factory.mktemp("packages")
    return {
        v: write_pkg(folder, build_zip(package_entries(v)), f"snugboard-{v}.zip", v)
        for v in ("0.9.0", "1.0.0", "1.1.0")
    }


# ----------------------------------------------------------------------------------------------
# A config folder with other content, and a way to prove it did not change
# ----------------------------------------------------------------------------------------------


def make_config(root: Path) -> Path:
    cfg = root / "ha config"
    (cfg / ".storage").mkdir(parents=True)
    (cfg / "custom_components" / "other_thing").mkdir(parents=True)
    (cfg / "configuration.yaml").write_text("homeassistant:\n  name: Invented\n")
    (cfg / "secrets.yaml").write_text("invented_key: invented-value\n")
    (cfg / ".storage" / "lovelace").write_text('{"data": {"config": {"views": []}}}\n')
    (cfg / ".storage" / "auth").write_text('{"data": {"users": []}}\n')
    (cfg / "custom_components" / "other_thing" / "__init__.py").write_text("# someone else\n")
    (cfg / "custom_components" / "other_thing" / "manifest.json").write_text("{}\n")
    return cfg


def snap(root: Path) -> Snapshot:
    """Every entry under root: type, permissions and bytes (links: the target). No times."""
    out: Snapshot = {}
    for dirpath, dirnames, filenames in os.walk(root):
        for name in sorted(dirnames + filenames):
            path = Path(dirpath) / name
            rel = path.relative_to(root).as_posix()
            if "__pycache__" in rel:
                continue
            st = path.lstat()
            if stat.S_ISLNK(st.st_mode):
                out[rel] = ("link", os.readlink(path))
            elif stat.S_ISDIR(st.st_mode):
                out[rel] = ("dir", stat.S_IMODE(st.st_mode))
            else:
                out[rel] = ("file", stat.S_IMODE(st.st_mode), path.read_bytes())
    return out


def outside(s: Snapshot) -> Snapshot:
    """What is not ours: everything except custom_components/snugboard and snugboard-install."""
    return {
        k: v
        for k, v in s.items()
        if not (
            k == "snugboard-install"
            or k.startswith("snugboard-install/")
            or k == "custom_components/snugboard"
            or k.startswith("custom_components/snugboard/")
        )
    }


def normalize(s: Snapshot) -> Snapshot:
    """Ignore the lock file, and an install folder that holds nothing else."""
    s = {k: v for k, v in s.items() if k != "snugboard-install/lock"}
    if "snugboard-install" in s and not any(k.startswith("snugboard-install/") for k in s):
        del s["snugboard-install"]
    return s


@dataclass
class Result:
    code: int
    out: str
    err: str

    @property
    def text(self) -> str:
        return self.out + self.err


def run(*argv: str) -> Result:
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        code = mod.main(list(argv))
    return Result(code, out.getvalue(), err.getvalue())


def install(cfg: Path, pkg: Pkg, *extra: str, digest: str | None = None) -> Result:
    return run(
        "install", str(pkg.path), "--config", str(cfg), "--sha256", digest or pkg.sha, *extra
    )


def installed_version(cfg: Path) -> str:
    data = json.loads((cfg / "custom_components" / "snugboard" / "manifest.json").read_text())
    return str(data["version"])


def previous_version(cfg: Path) -> str:
    data = json.loads((cfg / "snugboard-install" / "previous" / "manifest.json").read_text())
    return str(data["version"])


@pytest.fixture
def cfg(tmp_path: Path) -> Path:
    return make_config(tmp_path)


@pytest.fixture
def two_versions(cfg: Path, pkgs: dict[str, Pkg]) -> Path:
    """0.9.0 is the previous version and 1.0.0 is installed."""
    assert install(cfg, pkgs["0.9.0"]).code == 0
    assert install(cfg, pkgs["1.0.0"]).code == 0
    return cfg


def assert_refused(result: Result, text: str) -> None:
    assert result.code == 1, result.text
    assert text in result.err, result.err
    assert "nothing was changed" in result.err


# ----------------------------------------------------------------------------------------------
# The good path
# ----------------------------------------------------------------------------------------------


def test_fresh_install_unpacks_exactly_the_package(cfg: Path, pkgs: dict[str, Pkg]) -> None:
    before = snap(cfg)
    result = install(cfg, pkgs["1.0.0"])
    assert result.code == 0, result.text
    assert "installed version 1.0.0" in result.out
    after = snap(cfg)
    assert outside(after) == outside(before)  # nothing else moved, in custom_components or outside
    root = cfg / "custom_components" / "snugboard"
    expected = {**make_files("1.0.0"), "package-info.json": make_info(make_files("1.0.0"), "1.0.0")}
    found = {p.relative_to(root).as_posix(): p.read_bytes() for p in root.rglob("*") if p.is_file()}
    assert found == expected
    for path in root.rglob("*"):
        mode = stat.S_IMODE(path.lstat().st_mode)
        assert mode == (0o755 if path.is_dir() else 0o644), path
    assert not (cfg / "snugboard-install" / "previous").exists()
    assert not (cfg / "snugboard-install" / "journal.json").exists()


def test_modes_do_not_depend_on_the_umask(cfg: Path, pkgs: dict[str, Pkg]) -> None:
    old = os.umask(0o077)
    try:
        assert install(cfg, pkgs["1.0.0"]).code == 0
    finally:
        os.umask(old)
    for base in (cfg / "custom_components" / "snugboard", cfg / "snugboard-install"):
        for path in [base, *base.rglob("*")]:
            if path.name == "lock":
                continue
            mode = stat.S_IMODE(path.lstat().st_mode)
            assert mode == (0o755 if path.is_dir() else 0o644), path


def test_upgrade_keeps_exactly_one_previous_version(cfg: Path, pkgs: dict[str, Pkg]) -> None:
    assert install(cfg, pkgs["0.9.0"]).code == 0
    assert install(cfg, pkgs["1.0.0"]).code == 0
    assert (installed_version(cfg), previous_version(cfg)) == ("1.0.0", "0.9.0")
    assert install(cfg, pkgs["1.1.0"]).code == 0
    assert (installed_version(cfg), previous_version(cfg)) == ("1.1.0", "1.0.0")
    leftovers = sorted(p.name for p in (cfg / "snugboard-install").iterdir())
    assert leftovers == ["lock", "previous"]


def test_same_bytes_again_changes_nothing_and_keeps_previous(
    two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    before = snap(two_versions)
    result = install(two_versions, pkgs["1.0.0"])
    assert result.code == 0
    assert "already installed" in result.out
    assert snap(two_versions) == before
    assert previous_version(two_versions) == "0.9.0"


def test_rollback_and_rollback_again_goes_forward(two_versions: Path) -> None:
    start = snap(two_versions)
    first = run("rollback", "--config", str(two_versions))
    assert first.code == 0, first.text
    assert (installed_version(two_versions), previous_version(two_versions)) == ("0.9.0", "1.0.0")
    assert outside(snap(two_versions)) == outside(start)
    second = run("rollback", "--config", str(two_versions))
    assert second.code == 0
    assert (installed_version(two_versions), previous_version(two_versions)) == ("1.0.0", "0.9.0")
    assert snap(two_versions) == start  # the same bytes as before the first rollback


def test_remove_deletes_only_our_two_folders(two_versions: Path) -> None:
    clean = snap(make_config(two_versions.parent / "clean"))
    result = run("remove", "--config", str(two_versions))
    assert result.code == 0, result.text
    assert snap(two_versions) == clean  # byte for byte what a config without Snugboard looks like


def test_remove_says_when_custom_components_is_left_empty(
    tmp_path: Path, pkgs: dict[str, Pkg]
) -> None:
    config = make_config(tmp_path)
    shutil.rmtree(config / "custom_components")
    assert install(config, pkgs["1.0.0"]).code == 0
    result = run("remove", "--config", str(config))
    assert result.code == 0, result.text
    assert "custom_components is empty now" in result.out
    assert (config / "custom_components").is_dir()


def test_remove_says_nothing_about_a_folder_that_holds_other_things(two_versions: Path) -> None:
    result = run("remove", "--config", str(two_versions))
    assert "is empty now" not in result.out


def test_remove_tells_the_user_to_delete_the_entry_first(two_versions: Path) -> None:
    result = run("remove", "--config", str(two_versions))
    first_line = result.out.splitlines()[0]
    assert "delete the Snugboard integration in Home Assistant" in first_line
    assert "removes the panel" in first_line


def test_remove_when_nothing_is_installed_changes_nothing(cfg: Path) -> None:
    before = snap(cfg)
    result = run("remove", "--config", str(cfg))
    assert result.code == 0
    assert "nothing to remove" in result.out
    assert snap(cfg) == before


def test_remove_after_a_hand_copied_install_needs_discard_changes(cfg: Path) -> None:
    folder = cfg / "custom_components" / "snugboard"
    folder.mkdir()
    (folder / "__init__.py").write_text("# copied by hand\n")
    before = snap(cfg)
    result = run("remove", "--config", str(cfg))
    assert_refused(result, "no package-info.json")
    assert snap(cfg) == before
    assert run("remove", "--config", str(cfg), "--discard-changes").code == 0
    assert not folder.exists()
    assert not (cfg / "snugboard-install").exists()


def test_dry_run_writes_nothing(cfg: Path, pkgs: dict[str, Pkg]) -> None:
    before = snap(cfg)
    result = install(cfg, pkgs["1.0.0"], "--dry-run")
    assert result.code == 0
    assert "would unpack 6 files" in result.out
    assert "would put version 1.0.0" in result.out
    assert snap(cfg) == before


def test_dry_run_on_an_installed_house_names_what_would_happen(
    two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    before = snap(two_versions)
    result = install(two_versions, pkgs["1.1.0"], "--dry-run")
    assert result.code == 0
    assert "would delete the previous version (0.9.0)" in result.out
    assert "would keep version 1.0.0 as the previous version" in result.out
    for command in (["rollback"], ["remove"]):
        assert run(*command, "--config", str(two_versions), "--dry-run").code == 0
    assert snap(two_versions) == before


def test_status_reports_both_versions(two_versions: Path) -> None:
    result = run("status", "--config", str(two_versions))
    assert result.code == 0
    assert "installed: version 1.0.0, every file matches" in result.out
    assert "previous: version 0.9.0" in result.out


def test_a_zip_made_by_the_node_package_writer_installs(cfg: Path, tmp_path: Path) -> None:
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is not installed")
    files = make_files("2.0.0")
    source = tmp_path / "files.json"
    source.write_text(json.dumps({p: d.decode() for p, d in files.items()}))
    out_zip = tmp_path / "from-node.zip"
    lib = (REPO / "scripts" / "package-lib.mjs").as_uri()
    code = (
        "import {readFileSync, writeFileSync} from 'node:fs';"
        f"import {{buildEntries, writeZip}} from '{lib}';"
        f"const f = JSON.parse(readFileSync('{source}', 'utf8'));"
        "const files = Object.entries(f).map(([path, s]) => ({path, data: Buffer.from(s)}));"
        "const {entries} = buildEntries(files, '2.0.0');"
        f"writeFileSync('{out_zip}', writeZip(entries));"
    )
    done = subprocess.run(
        [node, "--input-type=module", "-e", code], capture_output=True, text=True, check=False
    )
    assert done.returncode == 0, done.stderr
    pkg = write_pkg(tmp_path, out_zip.read_bytes(), "node.zip")
    result = install(cfg, pkg)
    assert result.code == 0, result.text
    assert installed_version(cfg) == "2.0.0"


def chunked_entries(version: str = "3.0.0") -> list[Entry]:
    """A package like the one the build makes now: the panel and a chunk next to it."""
    files = make_files(version)
    files["frontend/chunk-AAAAAAAA.js"] = b"export const part = 1;\n"
    entries = [Entry(p, d) for p, d in sorted(files.items())]
    entries.append(Entry("package-info.json", make_info(files, version)))
    return entries


def test_a_package_with_a_chunk_installs_exactly_the_listed_files(
    cfg: Path, tmp_path: Path
) -> None:
    pkg = write_pkg(tmp_path, build_zip(chunked_entries()), "chunked.zip")
    result = install(cfg, pkg)
    assert result.code == 0, result.text
    frontend = cfg / "custom_components" / "snugboard" / "frontend"
    assert sorted(p.name for p in frontend.iterdir()) == [
        "chunk-AAAAAAAA.js",
        "snugboard-panel.js",
    ]


def test_a_chunk_that_the_list_does_not_name_is_refused(cfg: Path, tmp_path: Path) -> None:
    entries = [
        *chunked_entries()[:-1],
        Entry("frontend/chunk-BBBBBBBB.js", b"x"),
        chunked_entries()[-1],
    ]
    pkg = write_pkg(tmp_path, build_zip(entries), "extra-chunk.zip")
    assert_refused(
        install(cfg, pkg), "frontend/chunk-BBBBBBBB.js, which package-info.json does not list"
    )


def test_a_chunk_that_the_list_names_but_the_zip_lacks_is_refused(
    cfg: Path, tmp_path: Path
) -> None:
    entries = [e for e in chunked_entries() if e.name != "frontend/chunk-AAAAAAAA.js"]
    pkg = write_pkg(tmp_path, build_zip(entries), "missing-chunk.zip")
    assert_refused(install(cfg, pkg), "lacks frontend/chunk-AAAAAAAA.js")


def test_running_as_root_gives_the_files_to_the_owner_of_the_config_folder(
    cfg: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    calls: list[tuple[str, int, int]] = []
    monkeypatch.setattr(os, "geteuid", lambda: 0)
    monkeypatch.setattr(os, "chown", lambda path, uid, gid: calls.append((str(path), uid, gid)))
    assert install(cfg, pkgs["1.0.0"]).code == 0
    st = cfg.stat()
    assert calls
    assert {(uid, gid) for _p, uid, gid in calls} == {(st.st_uid, st.st_gid)}
    staged = {Path(p).name for p, _u, _g in calls}
    assert {"manifest.json", "package-info.json", "snugboard-panel.js", "staging"} <= staged


def test_discard_changes_replaces_an_edited_folder_and_keeps_previous(
    two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    (two_versions / "custom_components" / "snugboard" / "__init__.py").write_text("# edited\n")
    refused = install(two_versions, pkgs["1.1.0"])
    assert_refused(refused, "changed: __init__.py")
    done = install(two_versions, pkgs["1.1.0"], "--discard-changes")
    assert done.code == 0, done.text
    assert installed_version(two_versions) == "1.1.0"
    assert previous_version(two_versions) == "0.9.0"  # the edited copy did not become the previous
    assert not (two_versions / "snugboard-install" / "old").exists()


def test_python_pycache_in_the_installed_folder_is_not_a_change(
    two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    cache = two_versions / "custom_components" / "snugboard" / "__pycache__"
    cache.mkdir()
    (cache / "x.cpython-314.pyc").write_bytes(b"\0")
    assert install(two_versions, pkgs["1.1.0"]).code == 0


SYSTEM_PYTHON = Path("/usr/bin/python3")


@pytest.mark.skipif(not SYSTEM_PYTHON.exists(), reason="no /usr/bin/python3")
def test_whole_cycle_runs_with_the_system_python(cfg: Path, pkgs: dict[str, Pkg]) -> None:
    probe = subprocess.run(
        [str(SYSTEM_PYTHON), "-c", "import sys; print(sys.version_info >= (3, 9))"],
        capture_output=True,
        text=True,
        check=False,
    )
    if probe.stdout.strip() != "True":
        pytest.skip("system python is older than 3.9")

    def cli(*argv: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [str(SYSTEM_PYTHON), "-I", str(SCRIPT), *argv],
            capture_output=True,
            text=True,
            check=False,
        )

    for version in ("0.9.0", "1.0.0"):
        p = pkgs[version]
        done = cli("install", str(p.path), "--config", str(cfg), "--sha256", p.sha)
        assert done.returncode == 0, done.stderr
    assert cli("rollback", "--config", str(cfg)).returncode == 0
    assert installed_version(cfg) == "0.9.0"
    assert cli("status", "--config", str(cfg)).returncode == 0
    assert cli("remove", "--config", str(cfg)).returncode == 0
    assert not (cfg / "custom_components" / "snugboard").exists()


def test_the_script_compiles_and_uses_only_the_standard_library() -> None:
    import ast

    tree = ast.parse(SCRIPT.read_text())
    imported = {
        alias.name.split(".")[0]
        for node in ast.walk(tree)
        if isinstance(node, ast.Import)
        for alias in node.names
    } | {
        (node.module or "").split(".")[0]
        for node in ast.walk(tree)
        if isinstance(node, ast.ImportFrom)
    }
    assert imported <= set(sys.stdlib_module_names)
    network = {"socket", "urllib", "http", "ssl", "ftplib", "smtplib", "requests", "subprocess"}
    assert not imported & network


# ----------------------------------------------------------------------------------------------
# Refusals: a red case for each, and the config folder is the same afterwards
# ----------------------------------------------------------------------------------------------


def bad_zip(data: bytes, tmp: Path) -> Pkg:
    return write_pkg(tmp, data, "bad.zip")


def replace_entry(entries: list[Entry], name: str, **changes: Any) -> list[Entry]:
    out = []
    for e in entries:
        if e.name == name:
            e = Entry(**{**e.__dict__, **changes})
        out.append(e)
    return out


def with_extra(entries: list[Entry], extra: Entry) -> list[Entry]:
    return [*entries[:-1], extra, entries[-1]]


def good_entries() -> list[Entry]:
    return package_entries("1.0.0")


def package_with_pycache() -> list[Entry]:
    """Its own list names the cache file, so only the rule about cache files can refuse it."""
    files = {**make_files("1.0.0"), "__pycache__/evil.cpython-314.pyc": b"x"}
    files["package-info.json"] = make_info(files, "1.0.0")
    return [Entry(name, data) for name, data in files.items()]


def zip_cases() -> dict[str, tuple[Callable[[], bytes], str]]:
    big_zeros = b"\0" * (9 * 1024 * 1024)
    return {
        "zip slip with ..": (
            lambda: build_zip(with_extra(good_entries(), Entry("../evil.py", b"x"))),
            "unsafe name",
        ),
        "zip slip in the middle": (
            lambda: build_zip(with_extra(good_entries(), Entry("a/../../evil.py", b"x"))),
            "unsafe name",
        ),
        "cache file of Python": (
            lambda: build_zip(package_with_pycache()),
            "a cache file of Python",
        ),
        "absolute path": (
            lambda: build_zip(with_extra(good_entries(), Entry("/etc/evil.py", b"x"))),
            "unsafe name",
        ),
        "backslash": (
            lambda: build_zip(with_extra(good_entries(), Entry("a\\evil.py", b"x"))),
            "unsafe name",
        ),
        "drive letter": (
            lambda: build_zip(with_extra(good_entries(), Entry("C:evil.py", b"x"))),
            "unsafe name",
        ),
        "dot segment": (
            lambda: build_zip(with_extra(good_entries(), Entry("./evil.py", b"x"))),
            "unsafe name",
        ),
        "empty segment": (
            lambda: build_zip(with_extra(good_entries(), Entry("a//evil.py", b"x"))),
            "unsafe name",
        ),
        "control character in a name": (
            lambda: build_zip(with_extra(good_entries(), Entry("a\x00b.py", b"x"))),
            "unsafe name",
        ),
        "newline at the end of a name": (
            lambda: build_zip(with_extra(good_entries(), Entry("evil.py\n", b"x"))),
            "unsafe name",
        ),
        "very long name": (
            lambda: build_zip(with_extra(good_entries(), Entry("a" * 400 + ".py", b"x"))),
            "unsafe name",
        ),
        "too deep": (
            lambda: build_zip(with_extra(good_entries(), Entry("a/b/c/d/e/f/g/h.py", b"x"))),
            "unsafe name",
        ),
        "duplicate name": (
            lambda: build_zip(
                with_extra(good_entries(), Entry("__init__.py", b"# a second one\n"))
            ),
            "twice",
        ),
        "names that differ only in capitals": (
            lambda: build_zip(with_extra(good_entries(), Entry("MANIFEST.JSON", b"{}"))),
            "twice",
        ),
        "a file and a folder with one name": (
            lambda: build_zip(with_extra(good_entries(), Entry("__init__.py/x.py", b"x"))),
            "both a file and a folder",
        ),
        "symlink entry": (
            lambda: build_zip(
                with_extra(good_entries(), Entry("link.py", b"/etc/passwd", mode=0o120777))
            ),
            "not a plain file",
        ),
        "device entry": (
            lambda: build_zip(with_extra(good_entries(), Entry("dev.py", b"", mode=0o020644))),
            "not a plain file",
        ),
        "directory entry": (
            lambda: build_zip(with_extra(good_entries(), Entry("folder", b"", mode=0o040755))),
            "not a plain file",
        ),
        "setuid file": (
            lambda: build_zip(replace_entry(good_entries(), "__init__.py", mode=0o104755)),
            "setuid",
        ),
        "encrypted entry": (
            lambda: build_zip(replace_entry(good_entries(), "__init__.py", flags=0x0801)),
            "encrypted",
        ),
        "data descriptor flag": (
            lambda: build_zip(replace_entry(good_entries(), "__init__.py", flags=0x0808)),
            "zip features",
        ),
        "local header name differs from the directory": (
            lambda: build_zip(replace_entry(good_entries(), "__init__.py", local_name="evil.py")),
            "differs between its two lists",
        ),
        "an entry that points at another entry's local header": (
            lambda: build_zip(
                [
                    *good_entries()[:-1],
                    Entry("copy.py", b"x", lho=0),
                    good_entries()[-1],
                ]
            ),
            "differs between its two lists",
        ),
        "wrong crc inside the zip": (
            lambda: build_zip(replace_entry(good_entries(), "__init__.py", crc=12345)),
            "checksum inside the zip",
        ),
        "extra file": (
            lambda: build_zip(with_extra(good_entries(), Entry("extra.py", b"print(1)\n"))),
            "does not list",
        ),
        "missing file": (
            lambda: build_zip([e for e in good_entries() if e.name != "translations/en.json"]),
            "lacks translations/en.json",
        ),
        "altered file with a matching crc": (
            lambda: build_zip(replace_entry(good_entries(), "__init__.py", data=b"# evil\n")),
            "differs from package-info.json",
        ),
        "no package-info.json": (
            lambda: build_zip([e for e in good_entries() if e.name != "package-info.json"]),
            "no package-info.json",
        ),
        "package-info.json is not json": (
            lambda: build_zip(replace_entry(good_entries(), "package-info.json", data=b"not json")),
            "not readable",
        ),
        "package-info.json lists an unsafe path": (
            lambda: build_zip(
                replace_entry(
                    good_entries(),
                    "package-info.json",
                    data=json.dumps(
                        {
                            "name": "snugboard",
                            "version": "1.0.0",
                            "files": [{"path": "../x", "bytes": 1, "sha256": "0" * 64}],
                        }
                    ).encode(),
                )
            ),
            "damaged file list",
        ),
        "version of manifest.json differs from package-info.json": (
            lambda: _manifest_variant({"domain": "snugboard", "version": "9.9.9"}),
            "version in manifest.json",
        ),
        "wrong domain": (
            lambda: _manifest_variant({"domain": "other", "version": "1.0.0"}),
            "not the snugboard integration",
        ),
        "no manifest.json": (
            lambda: _without_listed("manifest.json"),
            "has no manifest.json",
        ),
        "zip comment": (
            lambda: build_zip(good_entries(), comment=b"hello"),
            "not a Snugboard package",
        ),
        "bytes after the zip": (
            lambda: build_zip(good_entries(), trailing=b"junk"),
            "not a Snugboard package",
        ),
        "not a zip": (
            lambda: b"this is not a zip file at all, but long enough",
            "not a Snugboard package",
        ),
        "empty file": (lambda: b"", "not a Snugboard package"),
        "too many files": (
            lambda: build_zip(good_entries() + [Entry(f"f{i}.py", b"x") for i in range(300)]),
            "entries",
        ),
        "one file over the size limit (a zip bomb)": (
            lambda: build_zip(with_extra(good_entries(), Entry("bomb.bin", big_zeros, method=8))),
            "over the limit",
        ),
        "many files that together are too large": (
            lambda: build_zip(
                good_entries()
                + [Entry(f"big{i}.bin", b"\0" * (7 * 1024 * 1024), method=8) for i in range(4)]
            ),
            "more than",
        ),
        "a file larger than it says it is": (
            lambda: build_zip(
                replace_entry(
                    good_entries(),
                    "__init__.py",
                    data=b"\0" * 2_000_000,
                    method=8,
                    usize=10,
                    crc=0,
                )
            ),
            "not as large as its list says",
        ),
    }


def _manifest_variant(manifest: dict[str, str]) -> bytes:
    files = make_files("1.0.0")
    files["manifest.json"] = json.dumps(manifest).encode()
    entries = [Entry(p, d) for p, d in sorted(files.items())]
    entries.append(Entry("package-info.json", make_info(files, "1.0.0")))
    return build_zip(entries)


def _without_listed(name: str) -> bytes:
    files = make_files("1.0.0")
    del files[name]
    entries = [Entry(p, d) for p, d in sorted(files.items())]
    entries.append(Entry("package-info.json", make_info(files, "1.0.0")))
    return build_zip(entries)


CASES = zip_cases()


@pytest.mark.parametrize("name", sorted(CASES))
def test_a_bad_package_is_refused_and_nothing_changes(
    name: str, two_versions: Path, tmp_path: Path
) -> None:
    make, expected = CASES[name]
    pkg = bad_zip(make(), tmp_path)  # the checksum given is the real one of this file
    before = snap(two_versions)
    result = install(two_versions, pkg)
    assert_refused(result, expected)
    assert snap(two_versions) == before


@pytest.mark.parametrize("name", ["extra file", "zip slip with ..", "symlink entry"])
def test_a_bad_package_is_refused_on_a_clean_config_too(
    name: str, cfg: Path, tmp_path: Path
) -> None:
    make, expected = CASES[name]
    before = snap(cfg)
    assert_refused(install(cfg, bad_zip(make(), tmp_path)), expected)
    assert snap(cfg) == before  # not even an empty snugboard-install folder


def test_the_good_zip_of_every_case_is_accepted(cfg: Path, tmp_path: Path) -> None:
    # The red cases above are variations of this one, so a refusal is about the variation.
    pkg = bad_zip(build_zip(good_entries()), tmp_path)
    assert install(cfg, pkg).code == 0


def test_wrong_checksum_is_refused(two_versions: Path, pkgs: dict[str, Pkg]) -> None:
    before = snap(two_versions)
    result = install(two_versions, pkgs["1.1.0"], digest=pkgs["1.0.0"].sha)
    assert_refused(result, "checksum of the package file does not match")
    assert "not from next to the file" in result.err
    assert snap(two_versions) == before


@pytest.mark.parametrize("digest", ["", "abc", "z" * 64, "0" * 63])
def test_a_malformed_checksum_argument_is_refused(
    digest: str, cfg: Path, pkgs: dict[str, Pkg]
) -> None:
    before = snap(cfg)
    assert_refused(install(cfg, pkgs["1.0.0"], digest=digest or " "), "64 hexadecimal")
    assert snap(cfg) == before


def test_the_checksum_argument_is_required(cfg: Path, pkgs: dict[str, Pkg]) -> None:
    with pytest.raises(SystemExit) as raised, contextlib.redirect_stderr(io.StringIO()):
        mod.main(["install", str(pkgs["1.0.0"].path), "--config", str(cfg)])
    assert raised.value.code == 1  # wrong usage is a refusal; 2 means half done


def test_a_sha256_file_next_to_the_zip_is_not_proof(
    cfg: Path, pkgs: dict[str, Pkg], tmp_path: Path
) -> None:
    # The attacker swaps the zip and the .sha256 file that sits next to it.
    evil = build_zip(with_extra(good_entries(), Entry("evil.py", b"x")))
    pkg = bad_zip(evil, tmp_path)
    (tmp_path / "bad.zip.sha256").write_text(f"{pkg.sha}  bad.zip\n")
    before = snap(cfg)
    result = install(cfg, pkg, digest=pkgs["1.0.0"].sha)  # the checksum from the build log
    assert_refused(result, "does not match")
    assert snap(cfg) == before


def test_one_changed_byte_in_the_zip_is_refused(
    cfg: Path, pkgs: dict[str, Pkg], tmp_path: Path
) -> None:
    original = pkgs["1.0.0"].path.read_bytes()
    for position in (0, len(original) // 2, len(original) - 1):
        changed = bytearray(original)
        changed[position] ^= 0x01
        damaged = write_pkg(tmp_path, bytes(changed), f"damaged-{position}.zip")
        before = snap(cfg)
        result = install(cfg, damaged, digest=pkgs["1.0.0"].sha)
        assert_refused(result, "does not match")
        assert snap(cfg) == before


def test_a_zip_that_is_too_large_is_refused_before_it_is_read_whole(
    cfg: Path, tmp_path: Path
) -> None:
    path = tmp_path / "huge.zip"
    with path.open("wb") as handle:
        handle.truncate(mod.MAX_ZIP_BYTES + 1)
    before = snap(cfg)
    result = run("install", str(path), "--config", str(cfg), "--sha256", "0" * 64)
    assert_refused(result, "more than")
    assert snap(cfg) == before


def test_a_zip_path_that_is_a_symlink_is_refused(
    cfg: Path, pkgs: dict[str, Pkg], tmp_path: Path
) -> None:
    link = tmp_path / "link.zip"
    link.symlink_to(pkgs["1.0.0"].path)
    before = snap(cfg)
    result = install(cfg, Pkg(link, pkgs["1.0.0"].sha, "1.0.0"))
    assert_refused(result, "cannot open the package file")
    assert snap(cfg) == before


def test_a_missing_zip_is_refused(cfg: Path, tmp_path: Path) -> None:
    result = run("install", str(tmp_path / "nope.zip"), "--config", str(cfg), "--sha256", "0" * 64)
    assert_refused(result, "cannot open the package file")


def test_a_folder_without_configuration_yaml_is_refused(
    tmp_path: Path, pkgs: dict[str, Pkg]
) -> None:
    folder = tmp_path / "not a config"
    folder.mkdir()
    before = snap(folder)
    assert_refused(install(folder, pkgs["1.0.0"]), "no configuration.yaml")
    assert snap(folder) == before
    for command in ("rollback", "remove", "status"):
        result = run(command, "--config", str(folder))
        assert result.code == 1, command
    assert snap(folder) == before


def test_a_missing_config_folder_is_refused(tmp_path: Path, pkgs: dict[str, Pkg]) -> None:
    assert_refused(install(tmp_path / "missing", pkgs["1.0.0"]), "is not a folder")
    assert not (tmp_path / "missing").exists()


def test_the_config_folder_argument_is_required(pkgs: dict[str, Pkg]) -> None:
    with pytest.raises(SystemExit) as raised, contextlib.redirect_stderr(io.StringIO()):
        mod.main(["install", str(pkgs["1.0.0"].path), "--sha256", pkgs["1.0.0"].sha])
    assert raised.value.code == 1


@pytest.mark.parametrize(
    "which", ["custom_components", "custom_components/snugboard", "snugboard-install"]
)
def test_a_symlink_where_the_script_writes_is_refused(
    which: str, cfg: Path, pkgs: dict[str, Pkg], tmp_path: Path
) -> None:
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    (elsewhere / "keep.txt").write_text("keep\n")
    link = cfg / which
    if which == "custom_components":
        shutil.rmtree(link)
    elif which == "custom_components/snugboard":
        pass
    link.symlink_to(elsewhere)
    before = snap(cfg)
    for argv in (
        ["install", str(pkgs["1.0.0"].path), "--sha256", pkgs["1.0.0"].sha],
        ["rollback"],
        ["remove"],
        ["status"],
    ):
        result = run(*argv[:1], *argv[1:], "--config", str(cfg))
        assert result.code == 1, (argv, result.text)
        assert "symbolic link" in result.err
    assert snap(cfg) == before
    assert (elsewhere / "keep.txt").read_text() == "keep\n"
    assert sorted(p.name for p in elsewhere.iterdir()) == ["keep.txt"]


@pytest.mark.parametrize("which", ["previous", "staging", "old", "swap"])
def test_a_symlink_inside_snugboard_install_is_refused(
    which: str, two_versions: Path, pkgs: dict[str, Pkg], tmp_path: Path
) -> None:
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    link = two_versions / "snugboard-install" / which
    if link.exists():
        shutil.rmtree(link)
    link.symlink_to(elsewhere)
    before = snap(two_versions)
    result = install(two_versions, pkgs["1.1.0"])
    assert_refused(result, "symbolic link")
    assert snap(two_versions) == before
    assert list(elsewhere.iterdir()) == []


@pytest.mark.parametrize("change", ["changed", "extra", "missing", "link", "no-info"])
@pytest.mark.parametrize("command", ["install", "rollback", "remove"])
def test_an_edited_installed_folder_is_refused_with_the_files_named(
    command: str, change: str, two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    folder = two_versions / "custom_components" / "snugboard"
    named = {
        "changed": ("__init__.py", "changed: __init__.py"),
        "extra": ("secret_note.py", "extra file: secret_note.py"),
        "missing": ("translations/en.json", "missing: translations/en.json"),
        "link": ("evil_link", "link: evil_link"),
        "no-info": ("package-info.json", "no package-info.json"),
    }
    target, expected = named[change]
    if change == "changed":
        (folder / target).write_text("# edited\n")
    elif change == "extra":
        (folder / target).write_text("# mine\n")
    elif change in ("missing", "no-info"):
        (folder / target).unlink()
    else:
        (folder / target).symlink_to("/etc/hostname")
    before = snap(two_versions)
    argv = {
        "install": ["install", str(pkgs["1.1.0"].path), "--sha256", pkgs["1.1.0"].sha],
        "rollback": ["rollback"],
        "remove": ["remove"],
    }[command]
    result = run(*argv, "--config", str(two_versions))
    assert_refused(result, expected)
    assert "--discard-changes" in result.err
    assert snap(two_versions) == before


def test_a_changed_package_info_file_is_noticed_through_the_other_files(
    two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    info = two_versions / "custom_components" / "snugboard" / "package-info.json"
    data = json.loads(info.read_text())
    data["files"][0]["bytes"] += 1
    info.write_text(json.dumps(data))
    before = snap(two_versions)
    assert_refused(install(two_versions, pkgs["1.1.0"]), "changed:")
    assert snap(two_versions) == before


def test_rollback_without_a_previous_version_is_refused(cfg: Path, pkgs: dict[str, Pkg]) -> None:
    before = snap(cfg)
    assert_refused(run("rollback", "--config", str(cfg)), "no previous version")
    assert snap(cfg) == before
    assert install(cfg, pkgs["1.0.0"]).code == 0
    after_install = snap(cfg)
    assert_refused(run("rollback", "--config", str(cfg)), "no previous version")
    assert snap(cfg) == after_install


@pytest.mark.parametrize("damage", ["changed", "extra", "missing", "no-info", "link", "version"])
def test_rollback_refuses_a_previous_version_that_does_not_match_its_package_info(
    damage: str, two_versions: Path
) -> None:
    previous = two_versions / "snugboard-install" / "previous"
    if damage == "changed":
        (previous / "__init__.py").write_text("# evil\n")
    elif damage == "extra":
        (previous / "evil.py").write_text("# evil\n")
    elif damage == "missing":
        (previous / "translations" / "en.json").unlink()
    elif damage == "no-info":
        (previous / "package-info.json").unlink()
    elif damage == "link":
        (previous / "evil").symlink_to("/etc/hostname")
    else:
        manifest = json.loads((previous / "manifest.json").read_text())
        manifest["version"] = "6.6.6"
        (previous / "manifest.json").write_text(json.dumps(manifest))
    before = snap(two_versions)
    result = run("rollback", "--config", str(two_versions))
    assert_refused(result, "previous version does not match its own package-info.json")
    assert snap(two_versions) == before


def test_a_second_run_at_the_same_time_is_refused(two_versions: Path, pkgs: dict[str, Pkg]) -> None:
    fd = os.open(two_versions / "snugboard-install" / "lock", os.O_RDWR)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        before = snap(two_versions)
        for argv in (
            ["install", str(pkgs["1.1.0"].path), "--sha256", pkgs["1.1.0"].sha],
            ["rollback"],
            ["remove"],
            ["status"],
        ):
            result = run(*argv, "--config", str(two_versions))
            assert result.code == 1, argv
            assert "lock" in result.err or "busy" in result.err
        assert snap(two_versions) == before
    finally:
        os.close(fd)
    assert install(two_versions, pkgs["1.1.0"]).code == 0


def test_a_damaged_journal_is_reported_with_what_to_do(two_versions: Path) -> None:
    (two_versions / "snugboard-install" / "journal.json").write_text("{not json")
    before = snap(two_versions)
    for command in ("rollback", "remove", "status"):
        result = run(command, "--config", str(two_versions))
        assert result.code == 2, command
        assert "journal.json is damaged" in result.err or "journal.json is damaged" in result.out
    assert snap(two_versions) == before


def test_a_journal_cannot_name_other_folders(two_versions: Path) -> None:
    journal = {
        "format": 1,
        "op": "install",
        "steps": [["current", "/tmp/elsewhere"]],  # noqa: S108
        "done": 0,
        "committed": False,
        "cleanup": [],
    }
    (two_versions / "snugboard-install" / "journal.json").write_text(json.dumps(journal))
    before = snap(two_versions)
    assert run("rollback", "--config", str(two_versions)).code == 2
    assert snap(two_versions) == before


# ----------------------------------------------------------------------------------------------
# Interruptions
# ----------------------------------------------------------------------------------------------


class Crash(BaseException):
    """The process dies here: no cleanup runs, as with a power cut."""


SCENARIOS = {
    "install-fresh": (0, "install", "1.0.0"),
    "install-over": (2, "install", "1.1.0"),
    "rollback": (2, "rollback", ""),
    "remove": (2, "remove", ""),
}
EXPECTED_STEPS = {
    "install-fresh": [
        "staging-start",
        "staged",
        "journal-0",
        "renamed-0",
        "committed",
        "cleanup-start",
        "cleanup-done",
    ],
    "install-over": [
        "staging-start",
        "staged",
        "journal-0",
        "renamed-0",
        "journal-1",
        "renamed-1",
        "journal-2",
        "renamed-2",
        "committed",
        "cleanup-start",
        "cleanup-done",
    ],
    "rollback": [
        "journal-0",
        "renamed-0",
        "journal-1",
        "renamed-1",
        "journal-2",
        "renamed-2",
        "committed",
        "cleanup-start",
        "cleanup-done",
    ],
    "remove": ["journal-0", "renamed-0", "committed", "cleanup-start", "cleanup-done"],
}
AFTER_COMMIT = ("committed", "cleanup-start", "cleanup-done")


def prepare(root: Path, scenario: str, pkgs: dict[str, Pkg]) -> tuple[Path, list[str]]:
    cfg = make_config(root)
    prior, command, version = SCENARIOS[scenario]
    if prior:
        assert install(cfg, pkgs["0.9.0"]).code == 0
        assert install(cfg, pkgs["1.0.0"]).code == 0
    if command == "install":
        pkg = pkgs[version]
        argv = ["install", str(pkg.path), "--config", str(cfg), "--sha256", pkg.sha]
    else:
        argv = [command, "--config", str(cfg)]
    return cfg, argv


def reference_end_state(tmp_path: Path, scenario: str, pkgs: dict[str, Pkg]) -> Snapshot:
    cfg, argv = prepare(tmp_path / "reference", scenario, pkgs)
    assert run(*argv).code == 0
    return normalize(snap(cfg))


def record_checkpoints(argv: list[str], monkeypatch: pytest.MonkeyPatch) -> list[str]:
    seen: list[str] = []
    monkeypatch.setattr(mod, "checkpoint", seen.append)
    assert run(*argv).code == 0
    return seen


@pytest.mark.parametrize("scenario", sorted(SCENARIOS))
def test_the_list_of_interruption_points_is_complete(
    scenario: str, tmp_path: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    _cfg, argv = prepare(tmp_path, scenario, pkgs)
    assert record_checkpoints(argv, monkeypatch) == EXPECTED_STEPS[scenario]


def points() -> list[Any]:
    return [
        pytest.param(scenario, step, id=f"{scenario}-{step}")
        for scenario, steps in EXPECTED_STEPS.items()
        for step in steps
    ]


@pytest.mark.parametrize(("scenario", "step"), points())
def test_a_failure_at_every_step_puts_everything_back(
    scenario: str,
    step: str,
    tmp_path: Path,
    pkgs: dict[str, Pkg],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cfg, argv = prepare(tmp_path / "run", scenario, pkgs)
    before = snap(cfg)

    def fail(name: str) -> None:
        if name == step:
            raise OSError(5, "injected failure")

    monkeypatch.setattr(mod, "checkpoint", fail)
    result = run(*argv)
    if step in AFTER_COMMIT:
        # The work is done and durable. Only the cleanup is left, and the message says so.
        assert result.code == 2, result.text
        assert "Run the same command again" in result.err
        monkeypatch.setattr(mod, "checkpoint", lambda _name: None)
        assert run(*argv).code == 0
        assert normalize(snap(cfg)) == reference_end_state(tmp_path, scenario, pkgs)
    else:
        assert result.code == 1, result.text
        assert "put everything back" in result.err or "injected failure" in result.err
        assert snap(cfg) == before  # byte for byte


@pytest.mark.parametrize(("scenario", "step"), points())
def test_a_crash_at_every_step_is_repaired_by_the_next_command(
    scenario: str,
    step: str,
    tmp_path: Path,
    pkgs: dict[str, Pkg],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    cfg, argv = prepare(tmp_path / "run", scenario, pkgs)
    before = normalize(snap(cfg))

    def die(name: str) -> None:
        if name == step:
            raise Crash

    monkeypatch.setattr(mod, "checkpoint", die)
    with pytest.raises(Crash):
        run(*argv)
    monkeypatch.setattr(mod, "checkpoint", lambda _name: None)

    # A good version is still there, whatever the step: the installed one, or one that the
    # journal puts back. Status tells the person what happened.
    if (cfg / "snugboard-install" / "journal.json").exists():
        status = run("status", "--config", str(cfg))
        assert status.code == 2
        assert "INTERRUPTED" in status.out

    if step not in AFTER_COMMIT:
        # Repair alone (what every command does first) restores the state from before.
        mod.Target(str(cfg)).recover()
        assert normalize(snap(cfg)) == before

    # And the next command finishes what it was asked to do.
    done = run(*argv)
    assert done.code == 0, done.text
    assert normalize(snap(cfg)) == reference_end_state(tmp_path, scenario, pkgs)


def test_there_is_a_version_in_place_after_a_crash_between_the_renames(
    two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Between 'current goes to previous' and 'new goes in place' there is no current folder.
    The journal is what makes that window safe."""

    def die(name: str) -> None:
        if name == "renamed-1":
            raise Crash

    monkeypatch.setattr(mod, "checkpoint", die)
    with pytest.raises(Crash):
        install(two_versions, pkgs["1.1.0"])
    assert not (two_versions / "custom_components" / "snugboard").exists()
    assert (two_versions / "snugboard-install" / "journal.json").exists()
    monkeypatch.setattr(mod, "checkpoint", lambda _name: None)
    result = run("rollback", "--config", str(two_versions))  # a different command repairs it first
    assert result.code == 0, result.text
    assert "put everything back" in result.out
    assert installed_version(two_versions) == "0.9.0"  # the repair, then the rollback asked for
    assert previous_version(two_versions) == "1.0.0"


def test_a_signal_during_the_swap_puts_everything_back(
    two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    before = snap(two_versions)

    def terminate(name: str) -> None:
        if name == "renamed-0":
            os.kill(os.getpid(), signal.SIGTERM)
            time.sleep(1)

    monkeypatch.setattr(mod, "checkpoint", terminate)
    result = install(two_versions, pkgs["1.1.0"])
    assert result.code == 1, result.text
    assert "signal" in result.err
    assert snap(two_versions) == before


# Every call of the os module that the script can make. A signal after each of them, one run per
# call, found what a signal at the checkpoints did not (Fable's review of phase 1, wave A).
OS_CALLS = [
    "mkdir",
    "rename",
    "unlink",
    "rmdir",
    "open",
    "write",
    "fsync",
    "close",
    "chmod",
    "listdir",
    "scandir",
    "lstat",
    "stat",
]


def count_os_calls(patch: pytest.MonkeyPatch, after: Callable[[int, str, Any], None]) -> list[str]:
    """Calls `after(n, name, args)` once the n-th call is done. Returns the names, in order."""
    seen: list[str] = []

    def wrap(name: str) -> Callable[..., Any]:
        real = getattr(os, name)

        def inner(*args: Any, **kwargs: Any) -> Any:
            result = real(*args, **kwargs)
            seen.append(name)
            after(len(seen), name, args)
            return result

        return inner

    for name in OS_CALLS:
        patch.setattr(os, name, wrap(name))
    return seen


def no_custom_components(cfg: Path, _pkgs: dict[str, Pkg]) -> None:
    shutil.rmtree(cfg / "custom_components")


def one_version(cfg: Path, pkgs: dict[str, Pkg]) -> None:
    assert install(cfg, pkgs["1.0.0"]).code == 0


def two_installs(cfg: Path, pkgs: dict[str, Pkg]) -> None:
    assert install(cfg, pkgs["0.9.0"]).code == 0
    assert install(cfg, pkgs["1.0.0"]).code == 0


SIGNAL_RUNS: dict[str, tuple[Callable[[Path, dict[str, Pkg]], None], str]] = {
    "first-install": (no_custom_components, "install"),
    "upgrade": (one_version, "install"),
    "rollback": (two_installs, "rollback"),
    "remove": (two_installs, "remove"),
}


@pytest.mark.parametrize("name", SIGNAL_RUNS)
def test_a_signal_after_any_file_operation_ends_whole_and_says_what_is_true(
    name: str, tmp_path: Path, pkgs: dict[str, Pkg]
) -> None:
    start, command = SIGNAL_RUNS[name]
    ready = make_config(tmp_path / "ready")
    start(ready, pkgs)
    before = snap(ready)

    def once(at: int, folder: Path) -> tuple[Result, Snapshot, list[str]]:
        shutil.copytree(ready, folder, symlinks=True)
        argv = [command, "--config", str(folder)]
        if command == "install":
            argv += [str(pkgs["1.1.0"].path), "--sha256", pkgs["1.1.0"].sha]

        def after(n: int, _name: str, _args: Any) -> None:
            if n == at:
                os.kill(os.getpid(), signal.SIGTERM)

        with pytest.MonkeyPatch.context() as patch:
            seen = count_os_calls(patch, after)
            result = run(*argv)
        end = snap(folder)
        return result, end, seen

    result, done, seen = once(0, tmp_path / "whole")
    assert result.code == 0, result.text
    assert len(seen) > 50
    codes = set()
    for at in range(1, len(seen) + 1):
        folder = tmp_path / str(at)
        result, end, _seen = once(at, folder)
        shutil.rmtree(folder)
        where = f"{name}, after call {at} ({seen[at - 1]}): {result.text}"
        codes.add(result.code)
        if result.code == 1:
            assert "nothing was changed" in result.err, where
            assert end == before, where  # byte for byte, no journal.json.tmp, no empty folder
        else:
            assert result.code == 0, where
            assert normalize(end) == normalize(done), where
            assert "already done" in result.err, where
    assert codes == {0, 1}


@pytest.mark.parametrize("command", ["install", "rollback", "remove"])
def test_a_disk_error_right_after_the_commit_does_not_say_that_nothing_changed(
    command: str, two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    """The committed journal has its name, and then syncing the folder fails."""
    fsync_path = mod.fsync_path
    journal = two_versions / "snugboard-install" / "journal.json"
    failed: list[str] = []

    def fail_once(path: str) -> None:
        if not failed and journal.exists() and json.loads(journal.read_text())["committed"]:
            failed.append(path)
            raise OSError(5, "injected failure")
        fsync_path(path)

    monkeypatch.setattr(mod, "fsync_path", fail_once)
    if command == "install":
        result = install(two_versions, pkgs["1.1.0"])
    else:
        result = run(command, "--config", str(two_versions))
    assert failed
    assert result.code == 0, result.text
    assert "nothing was changed" not in result.text
    if command == "remove":
        assert not (two_versions / "snugboard-install").exists()
        assert not (two_versions / "custom_components" / "snugboard").exists()
    else:
        assert installed_version(two_versions) == ("1.1.0" if command == "install" else "0.9.0")
        assert not journal.exists()


@pytest.mark.parametrize("folder", ["custom_components", "snugboard-install"])
def test_a_folder_that_is_made_and_then_fails_is_taken_away(
    tmp_path: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch, folder: str
) -> None:
    config = make_config(tmp_path)
    shutil.rmtree(config / "custom_components")
    before = snap(config)
    make_dir = mod.make_dir

    def fail(path: str) -> None:
        make_dir(path)
        if path == str(config / folder):
            raise OSError(5, "injected failure")

    monkeypatch.setattr(mod, "make_dir", fail)
    assert install(config, pkgs["1.0.0"]).code == 1
    assert snap(config) == before


def test_a_journal_that_cannot_be_written_leaves_no_half_file(
    two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    before = snap(two_versions)
    write = mod.write_file_fsync

    def full(path: str, data: bytes) -> None:
        if path.endswith("journal.json.tmp"):
            write(path, data[:5])
            raise OSError(28, "No space left on device")
        write(path, data)

    monkeypatch.setattr(mod, "write_file_fsync", full)
    result = install(two_versions, pkgs["1.1.0"])
    assert result.code == 1, result.text
    assert snap(two_versions) == before


@pytest.mark.parametrize("folder", ["custom_components", "snugboard-install"])
def test_a_signal_right_after_making_a_folder_leaves_no_empty_folder(
    tmp_path: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch, folder: str
) -> None:
    config = make_config(tmp_path)
    shutil.rmtree(config / "custom_components")
    before = snap(config)
    make_dir = mod.make_dir

    def interrupted(path: str) -> None:
        make_dir(path)
        if path == str(config / folder):
            os.kill(os.getpid(), signal.SIGTERM)
            time.sleep(1)

    monkeypatch.setattr(mod, "make_dir", interrupted)
    result = install(config, pkgs["1.0.0"])
    assert result.code == 1, result.text
    assert snap(config) == before


@pytest.mark.parametrize(
    "argv",
    [
        ["status"],
        ["install", "--dry-run"],
        ["rollback", "--dry-run"],
        ["remove", "--dry-run"],
        ["install"],
        ["rollback"],
        ["remove"],
    ],
    ids=" ".join,
)
def test_ctrl_c_while_it_only_looks_gives_a_message_and_changes_nothing(
    two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch, argv: list[str]
) -> None:
    before = snap(two_versions)

    look = mod.inspect_install

    def ctrl_c(root: str) -> Any:
        os.kill(os.getpid(), signal.SIGINT)
        time.sleep(0.1)
        return look(root)

    monkeypatch.setattr(mod, "inspect_install", ctrl_c)
    args = [*argv, "--config", str(two_versions)]
    if argv[0] == "install":
        args += [str(pkgs["1.1.0"].path), "--sha256", pkgs["1.1.0"].sha]
    result = run(*args)
    assert result.code == 1, result.text
    assert "nothing was changed" in result.err
    assert "HALF DONE" not in result.err
    assert "Traceback" not in result.err
    assert snap(two_versions) == before


def test_ctrl_c_after_the_work_is_done_does_not_say_that_nothing_changed(
    two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    def ctrl_c(_path: str) -> None:
        os.kill(os.getpid(), signal.SIGINT)
        time.sleep(1)

    # "describe" is only used for the last message, after everything is in place.
    monkeypatch.setattr(mod, "describe", ctrl_c)
    result = install(two_versions, pkgs["1.1.0"])
    assert result.code == 0, result.text
    assert "already done" in result.err
    assert "Restart Home Assistant" in result.err
    assert "nothing was changed" not in result.err
    assert installed_version(two_versions) == "1.1.0"


def test_status_tells_that_files_are_left_that_may_need_another_user(
    two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse(path: str) -> None:
        raise PermissionError(13, "Permission denied", path)

    with monkeypatch.context() as patch:
        patch.setattr(mod.shutil, "rmtree", refuse)
        assert install(two_versions, pkgs["1.1.0"]).code == 2
        assert run("status", "--config", str(two_versions)).code == 2
    for result in (
        run("status", "--config", str(two_versions)),
        install(two_versions, pkgs["1.1.0"], "--dry-run"),
    ):
        assert result.code == 2
        assert "no extra step is needed" not in result.text
        assert "snugboard-install/old" in result.text
        assert "sudo" in result.text
    # With the permission repaired, the same command finishes.
    assert install(two_versions, pkgs["1.1.0"]).code == 0
    assert run("status", "--config", str(two_versions)).code == 0


def test_a_failure_while_unpacking_leaves_no_half_unpacked_folder(
    two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    before = snap(two_versions)
    real = mod.write_file_fsync
    calls: list[str] = []

    def flaky(path: str, data: bytes) -> None:
        calls.append(path)
        if len(calls) == 3:
            raise OSError(28, "no space left on device")
        real(path, data)

    monkeypatch.setattr(mod, "write_file_fsync", flaky)
    result = install(two_versions, pkgs["1.1.0"])
    assert_refused(result, "no space left")
    assert snap(two_versions) == before


def test_an_unpacked_copy_that_differs_from_the_package_is_never_swapped_in(
    two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    before = snap(two_versions)
    real = mod.write_file_fsync

    def corrupting(path: str, data: bytes) -> None:
        real(path, data[:-1] + b"?" if path.endswith("__init__.py") else data)

    monkeypatch.setattr(mod, "write_file_fsync", corrupting)
    result = install(two_versions, pkgs["1.1.0"])
    assert_refused(result, "does not match the package")
    assert snap(two_versions) == before


def test_leftover_scratch_folders_without_a_journal_are_removed(
    two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    staging = two_versions / "snugboard-install" / "staging"
    staging.mkdir()
    (staging / "half.py").write_text("# half\n")
    result = install(two_versions, pkgs["1.1.0"])
    assert result.code == 0
    assert "removed leftovers" in result.out
    assert installed_version(two_versions) == "1.1.0"


def test_a_real_sigkill_between_the_renames(
    two_versions: Path, pkgs: dict[str, Pkg], tmp_path: Path
) -> None:
    runner = tmp_path / "runner.py"
    runner.write_text(
        "import importlib.util, sys, time\n"
        "spec = importlib.util.spec_from_file_location('ip', sys.argv[1])\n"
        "m = importlib.util.module_from_spec(spec)\n"
        "spec.loader.exec_module(m)\n"
        "stop_at, marker = sys.argv[2], sys.argv[3]\n"
        "def checkpoint(name):\n"
        "    if name == stop_at:\n"
        "        open(marker, 'w').write('here')\n"
        "        time.sleep(300)\n"
        "m.checkpoint = checkpoint\n"
        "sys.exit(m.main(sys.argv[4:]))\n"
    )
    marker = tmp_path / "marker"
    pkg = pkgs["1.1.0"]
    argv = ["install", str(pkg.path), "--config", str(two_versions), "--sha256", pkg.sha]
    process = subprocess.Popen(
        [sys.executable, str(runner), str(SCRIPT), "renamed-1", str(marker), *argv]
    )
    try:
        deadline = time.monotonic() + 60
        while not marker.exists():
            assert process.poll() is None, "the install ended before the stop point"
            assert time.monotonic() < deadline, "the stop point was not reached"
            time.sleep(0.05)
        process.send_signal(signal.SIGKILL)
        process.wait(timeout=30)
    finally:
        if process.poll() is None:
            process.kill()
            process.wait(timeout=30)
    assert process.returncode == -signal.SIGKILL
    # Killed in the window with no installed folder: the journal and the old versions are there.
    assert not (two_versions / "custom_components" / "snugboard").exists()
    assert (two_versions / "snugboard-install" / "journal.json").exists()
    status = subprocess.run(
        [sys.executable, str(SCRIPT), "status", "--config", str(two_versions)],
        capture_output=True,
        text=True,
        check=False,
    )
    assert status.returncode == 2
    assert "INTERRUPTED" in status.stdout
    again = subprocess.run(
        [sys.executable, str(SCRIPT), *argv], capture_output=True, text=True, check=False
    )
    assert again.returncode == 0, again.stderr
    assert "put everything back" in again.stdout
    assert installed_version(two_versions) == "1.1.0"
    assert previous_version(two_versions) == "1.0.0"
    assert not (two_versions / "snugboard-install" / "journal.json").exists()


# ----------------------------------------------------------------------------------------------
# Other things around it
# ----------------------------------------------------------------------------------------------


def test_other_integrations_and_the_config_folder_are_never_touched(
    cfg: Path, pkgs: dict[str, Pkg]
) -> None:
    baseline = outside(snap(cfg))
    steps: list[Callable[[], Result]] = [
        lambda: install(cfg, pkgs["0.9.0"]),
        lambda: install(cfg, pkgs["1.0.0"]),
        lambda: run("rollback", "--config", str(cfg)),
        lambda: run("rollback", "--config", str(cfg)),
        lambda: install(cfg, pkgs["1.1.0"]),
        lambda: run("remove", "--config", str(cfg)),
    ]
    for step in steps:
        assert step().code == 0
        assert outside(snap(cfg)) == baseline


def test_every_message_is_one_line_and_names_a_next_step_when_it_refuses(
    two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    (two_versions / "custom_components" / "snugboard" / "__init__.py").write_text("# edited\n")
    result = install(two_versions, pkgs["1.1.0"])
    assert len(result.err.strip().splitlines()) == 1
    assert "--discard-changes" in result.err


def test_help_lists_the_four_commands(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as raised:
        mod.main(["--help"])
    assert raised.value.code == 0
    help_text = capsys.readouterr().out
    for command in ("install", "rollback", "remove", "status"):
        assert command in help_text


def test_the_version_string_in_messages_cannot_carry_control_characters() -> None:
    assert mod.SAFE_VERSION.match("1.0.0")
    assert not mod.SAFE_VERSION.match("1.0\x1b[31m")
    assert not mod.SAFE_VERSION.match("1.0\n")


@pytest.mark.parametrize(
    "argv",
    [
        [],
        ["frobnicate"],
        ["install"],
        ["install", "x.zip", "--config", "c"],  # no checksum
        ["rollback"],  # no config folder
        ["remove", "--config"],
        ["status", "--config", "c", "--nonsense"],
    ],
)
def test_wrong_usage_exits_1_not_2(argv: list[str]) -> None:
    err = io.StringIO()
    with pytest.raises(SystemExit) as raised, contextlib.redirect_stderr(err):
        mod.main(argv)
    assert raised.value.code == 1
    assert "refused, nothing was changed" in err.getvalue()


def test_help_still_exits_0() -> None:
    with pytest.raises(SystemExit) as raised, contextlib.redirect_stdout(io.StringIO()):
        mod.main(["install", "--help"])
    assert raised.value.code == 0


def writable_dirs_matter() -> bool:
    return os.geteuid() != 0


@contextlib.contextmanager
def read_only(path: Path) -> Iterator[None]:
    path.chmod(0o555)
    try:
        yield
    finally:
        path.chmod(0o755)


def argv_for(command: str, pkg: Pkg, cfg: Path) -> list[str]:
    if command == "install":
        return ["install", str(pkg.path), "--config", str(cfg), "--sha256", pkg.sha]
    return [command, "--config", str(cfg)]


def assert_clean_failure(result: Result, before: Snapshot, cfg: Path) -> None:
    assert "Traceback" not in result.err
    assert len(result.err.strip().splitlines()) == 1, result.err
    assert result.code in (1, 2), result.text
    if result.code == 1:
        assert "nothing was changed" in result.err
        assert snap(cfg) == before
    else:
        assert "run the same command again" in result.err


@pytest.mark.skipif(not writable_dirs_matter(), reason="root may write everywhere")
@pytest.mark.parametrize("command", ["install", "remove"])
def test_a_config_folder_that_cannot_be_written_gives_a_message(
    command: str, tmp_path: Path, pkgs: dict[str, Pkg]
) -> None:
    cfg = make_config(tmp_path)
    if command == "remove":
        folder = cfg / "custom_components" / "snugboard"
        folder.mkdir()
        (folder / "__init__.py").write_text("# by hand\n")
    before = snap(cfg)
    argv = argv_for(command, pkgs["1.0.0"], cfg)
    if command == "remove":
        argv.append("--discard-changes")
    with read_only(cfg):
        result = run(*argv)
    assert_clean_failure(result, before, cfg)
    assert "Permission denied" in result.err


@pytest.mark.skipif(not writable_dirs_matter(), reason="root may write everywhere")
@pytest.mark.parametrize("command", ["install", "rollback", "remove"])
def test_an_install_folder_that_cannot_be_written_gives_a_message(
    command: str, two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    before = snap(two_versions)
    argv = argv_for(command, pkgs["1.1.0"], two_versions)
    with read_only(two_versions / "snugboard-install"):
        result = run(*argv)
    assert_clean_failure(result, before, two_versions)
    assert result.code == 1  # nothing was done before the failure
    # Once the permissions are back, the same command works.
    assert run(*argv).code == 0


@pytest.mark.skipif(not writable_dirs_matter(), reason="root may write everywhere")
@pytest.mark.parametrize("command", ["rollback", "remove"])
def test_a_custom_components_folder_that_cannot_be_written_gives_a_message(
    command: str, two_versions: Path, pkgs: dict[str, Pkg]
) -> None:
    before = snap(two_versions)
    argv = argv_for(command, pkgs["1.1.0"], two_versions)
    with read_only(two_versions / "custom_components"):
        result = run(*argv)
    assert_clean_failure(result, before, two_versions)
    assert run(*argv).code == 0


@pytest.mark.parametrize("where", ["create the folder", "open the lock"])
@pytest.mark.parametrize("command", ["install", "remove"])
def test_a_full_disk_while_taking_the_lock_gives_a_message(
    command: str, where: str, tmp_path: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    cfg = make_config(tmp_path)
    if command == "remove":
        folder = cfg / "custom_components" / "snugboard"
        folder.mkdir()
        (folder / "__init__.py").write_text("# by hand\n")
    before = snap(cfg)
    real_open = os.open

    def full_open(path: Any, flags: int, *rest: Any) -> int:
        if str(path).endswith("/lock") and flags & os.O_CREAT:
            raise OSError(28, "No space left on device", str(path))
        return real_open(path, flags, *rest)

    def full_mkdir(path: str) -> None:
        raise OSError(28, "No space left on device", path)

    if where == "create the folder":
        monkeypatch.setattr(mod, "make_dir", full_mkdir)
    else:
        monkeypatch.setattr(os, "open", full_open)
    argv = argv_for(command, pkgs["1.0.0"], cfg)
    if command == "remove":
        argv.append("--discard-changes")
    result = run(*argv)
    monkeypatch.undo()
    assert_clean_failure(result, before, cfg)
    assert "No space left" in result.err


def test_a_full_disk_in_the_middle_of_the_swap_puts_everything_back(
    two_versions: Path, pkgs: dict[str, Pkg], monkeypatch: pytest.MonkeyPatch
) -> None:
    before = snap(two_versions)
    real = mod.write_file_fsync

    def full(path: str, data: bytes) -> None:
        if path.endswith("journal.json.tmp"):
            raise OSError(28, "No space left on device", path)
        real(path, data)

    monkeypatch.setattr(mod, "write_file_fsync", full)
    for command in ("install", "rollback", "remove"):
        result = run(*argv_for(command, pkgs["1.1.0"], two_versions))
        assert_clean_failure(result, before, two_versions)


def test_files_that_another_user_made_give_a_hint_and_the_command_can_be_repeated(
    two_versions: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Home Assistant often runs as another user, so its __pycache__ cannot be deleted by you."""
    real = shutil.rmtree

    def refuse(path: Any, *rest: Any, **named: Any) -> None:
        if str(path).endswith("/old"):
            raise PermissionError(13, "Permission denied", f"{path}/__pycache__")
        real(path, *rest, **named)

    monkeypatch.setattr(mod.shutil, "rmtree", refuse)
    result = run("remove", "--config", str(two_versions))
    assert result.code == 2, result.text
    assert "Permission denied" in result.err
    assert "another user" in result.err
    assert "__pycache__" in result.err  # the file to delete is named
    assert "Run this script as that user" in result.err
    monkeypatch.undo()
    again = run("remove", "--config", str(two_versions))
    assert again.code == 0, again.text
    assert not (two_versions / "snugboard-install").exists()
