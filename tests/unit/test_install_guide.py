"""The install guide (0.7.3): every command in docs/install-private.md runs as written.

The commands are read from the guide. Each fenced `sh` block follows a comment
`<!-- test: state=... -->` that says what the config folder looks like before it runs. The
three placeholders of the guide are replaced by real values; nothing else is changed.
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest

REPO = Path(__file__).resolve().parents[2]
GUIDE = REPO / "docs" / "install-private.md"
SCRIPT = REPO / "scripts" / "install-private.py"
TEXT = GUIDE.read_text()

_SPEC = importlib.util.spec_from_file_location(
    "snugboard_install_tests", REPO / "tests" / "unit" / "test_install_private.py"
)
assert _SPEC is not None
assert _SPEC.loader is not None
helpers: Any = importlib.util.module_from_spec(_SPEC)
sys.modules["snugboard_install_tests"] = helpers
_SPEC.loader.exec_module(helpers)

# "tools" installs something on the computer, so it is only compared with the versions of the
# repository. "build" has its own test: it needs git, Node and pnpm.
STATES = {"none", "fresh", "installed", "two", "ds-store", "edited", "tools", "build"}
PLACEHOLDERS = {"YOUR-CONFIG-FOLDER", "YOUR-PACKAGE.zip", "YOUR-CHECKSUM", "YOUR-COMMIT"}
DIRECTIVE = re.compile(r"^<!-- test: state=(\S+) -->$")


@dataclass
class Block:
    state: str
    code: str
    line: int


def blocks() -> list[Block]:
    found: list[Block] = []
    lines = TEXT.splitlines()
    i = 0
    state: str | None = None
    while i < len(lines):
        match = DIRECTIVE.match(lines[i])
        if match:
            state = match.group(1)
        elif lines[i].startswith("```sh"):
            start = i
            i += 1
            code: list[str] = []
            while not lines[i].startswith("```"):
                code.append(lines[i])
                i += 1
            found.append(Block(state or "MISSING", "\n".join(code), start + 1))
            state = None
        i += 1
    return found


BLOCKS = blocks()


@pytest.fixture(scope="session")
def pkgs(tmp_path_factory: pytest.TempPathFactory) -> dict[str, Any]:
    folder = tmp_path_factory.mktemp("guide-packages")
    return {
        v: helpers.write_pkg(
            folder, helpers.build_zip(helpers.package_entries(v)), f"snugboard-{v}.zip", v
        )
        for v in ("0.9.0", "1.0.0", "1.1.0")
    }


def test_the_guide_has_commands_and_every_block_says_its_state() -> None:
    assert len(BLOCKS) >= 10
    for block in BLOCKS:
        assert block.state in STATES, f"line {block.line}: state {block.state!r}"


def test_every_use_of_the_script_is_inside_a_tested_block() -> None:
    in_blocks = sum(b.code.count("python3 install-private.py") for b in BLOCKS)
    assert in_blocks == TEXT.count("python3 install-private.py")
    assert in_blocks >= 7


def test_only_known_placeholders_are_used() -> None:
    used = set(re.findall(r"YOUR-[A-Z.a-z-]+", TEXT))
    assert {u.rstrip(".") for u in used} <= PLACEHOLDERS | {"YOUR-PACKAGE"}
    assert not re.findall(r"<[a-z ]+>(?!\.zip)", "\n".join(b.code for b in BLOCKS))


def prepare(state: str, root: Path, pkgs: dict[str, Any]) -> Path:
    cfg: Path = helpers.make_config(root)
    if state in ("installed", "ds-store", "edited"):
        assert helpers.install(cfg, pkgs["1.0.0"]).code == 0
    if state == "two":
        assert helpers.install(cfg, pkgs["0.9.0"]).code == 0
        assert helpers.install(cfg, pkgs["1.0.0"]).code == 0
    folder = cfg / "custom_components" / "snugboard"
    if state == "ds-store":
        (folder / ".DS_Store").write_bytes(b"\x00\x00\x00\x01Bud1")
    if state == "edited":
        (folder / "__init__.py").write_text("# edited by hand\n")
    return cfg


def run_block(block: Block, cfg: Path, pkg: Any, work: Path) -> subprocess.CompletedProcess[str]:
    shutil.copy(SCRIPT, work / "install-private.py")
    shutil.copy(pkg.path, work / "snugboard-1.1.0.zip")
    shim = work / "bin"
    shim.mkdir()
    (shim / "python3").symlink_to(sys.executable)
    code = (
        block.code.replace("YOUR-CONFIG-FOLDER", str(cfg))
        .replace("YOUR-PACKAGE.zip", "snugboard-1.1.0.zip")
        .replace("YOUR-CHECKSUM", pkg.sha)
    )
    env = {**os.environ, "PATH": f"{shim}{os.pathsep}{os.environ['PATH']}"}
    return subprocess.run(
        ["sh", "-e", "-c", code], cwd=work, env=env, capture_output=True, text=True, check=False
    )


RUN_HERE = [b for b in BLOCKS if b.state not in ("tools", "build")]


@pytest.mark.parametrize("block", RUN_HERE, ids=[f"line-{b.line}" for b in RUN_HERE])
def test_every_command_in_the_guide_works_as_written(
    block: Block, tmp_path: Path, pkgs: dict[str, Any]
) -> None:
    tool = block.code.split()[0]
    if shutil.which(tool) is None:
        pytest.skip(f"{tool} is not installed on this machine")
    cfg = prepare(block.state, tmp_path / "home", pkgs)
    work = tmp_path / "work"
    work.mkdir()
    before = helpers.outside(helpers.snap(cfg))
    done = run_block(block, cfg, pkgs["1.1.0"], work)
    assert done.returncode == 0, f"{block.code}\n{done.stdout}\n{done.stderr}"
    assert helpers.outside(helpers.snap(cfg)) == before  # no other file in the config moved
    if block.code.startswith("python3 install-private.py install") and "--dry-run" in block.code:
        assert "dry run:" in done.stdout
        assert not (cfg / "custom_components" / "snugboard").exists()
    if block.state == "ds-store":
        status = helpers.run("status", "--config", str(cfg))
        assert status.code == 0
        assert "every file matches" in status.out


def test_the_ds_store_case_is_refused_with_the_message_the_guide_names(
    tmp_path: Path, pkgs: dict[str, Any]
) -> None:
    cfg = prepare("ds-store", tmp_path / "home", pkgs)
    result = helpers.install(cfg, pkgs["1.1.0"])
    assert result.code == 1
    assert "extra file: .DS_Store" in result.err
    assert "extra file: .DS_Store" in TEXT


def test_the_commands_that_are_not_run_here_are_real() -> None:
    package = json.loads((REPO / "package.json").read_text())
    assert "package" in package["scripts"]
    workflows = (REPO / ".github" / "workflows" / "checks.yml").read_text()
    assert "pnpm install --frozen-lockfile --ignore-scripts" in workflows
    assert "\npnpm install --frozen-lockfile --ignore-scripts\npnpm package\n" in TEXT


def test_the_guide_names_every_tool_with_the_version_of_the_repository() -> None:
    package = json.loads((REPO / "package.json").read_text())
    node = (REPO / ".node-version").read_text().strip()
    pnpm = package["packageManager"].removeprefix("pnpm@").split("+")[0]
    needs = TEXT[TEXT.index("## What you need") : TEXT.index("## 1. ")]
    assert f"Node {node}, exactly" in needs
    assert package["engines"]["node"] == node
    assert "engine-strict=true" in (REPO / ".npmrc").read_text()
    assert f"pnpm {pnpm}." in needs
    assert [b.code for b in BLOCKS if b.state == "tools"] == [
        f"npm install --global --ignore-scripts pnpm@{pnpm}"
    ]
    assert "- git." in needs


def test_the_build_commands_work_as_written(tmp_path: Path) -> None:
    """From an empty folder to a package that the install script accepts."""
    if shutil.which("pnpm") is None or shutil.which("node") is None:
        if os.environ.get("SNUGBOARD_GUIDE_BUILD"):
            pytest.fail("this job must run the build commands, and pnpm or node is missing")
        pytest.skip("pnpm is not installed; the job Containers / package runs this test")
    (block,) = [b for b in BLOCKS if b.state == "build"]
    head = subprocess.run(
        ["git", "rev-parse", "HEAD"], cwd=REPO, capture_output=True, text=True, check=True
    ).stdout.strip()
    # The address in the guide is used as written; git takes this checkout in its place.
    env = {
        **os.environ,
        "GIT_CONFIG_COUNT": "1",
        "GIT_CONFIG_KEY_0": f"url.{REPO}.insteadOf",
        "GIT_CONFIG_VALUE_0": "https://github.com/wouterdamman/snugboard.git",
    }
    code = block.code.replace("YOUR-COMMIT", head)
    done = subprocess.run(
        ["sh", "-e", "-c", code], cwd=tmp_path, env=env, capture_output=True, text=True, check=False
    )
    assert done.returncode == 0, f"{done.stdout}\n{done.stderr}"
    folder = tmp_path / "snugboard-package"
    (zip_path,) = folder.glob("snugboard-*.zip")
    assert zip_path.name in done.stdout.splitlines()
    cfg = helpers.make_config(tmp_path / "home")
    dry = subprocess.run(
        [
            sys.executable,
            str(folder / "install-private.py"),
            "install",
            str(zip_path),
            "--config",
            str(cfg),
            "--sha256",
            helpers.sha(zip_path.read_bytes()),
            "--dry-run",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    assert dry.returncode == 0, dry.stderr


def test_the_checksum_is_made_for_every_commit_on_main() -> None:
    """A commit that changes only documents gets a checksum too, on the page of the run."""
    workflow = (REPO / ".github" / "workflows" / "containers.yml").read_text()
    job = workflow[workflow.index("\n  package:") : workflow.index("\n  rehearsal:")]
    steps = job.split("\n      - ")[1:]
    last = next(i for i, step in enumerate(steps) if "GITHUB_STEP_SUMMARY" in step)
    for step in steps[2 : last + 1]:
        assert "steps.changed.outputs.run == 'true' || github.event_name == 'push'" in step, step
    assert "### Package checksum" in steps[last]
    assert '"Package checksum"' in TEXT
    assert "the pull request" not in TEXT


def test_the_guide_says_where_it_was_never_tried() -> None:
    part = TEXT[TEXT.index("### Where can the script run?") : TEXT.index("## 1. ")]
    for row in part.splitlines():
        if row.startswith("| Home Assistant OS"):
            assert "**No" in row
    assert "does not work on Windows" in TEXT
    assert "echo $?" in TEXT


def test_the_checksum_lines_the_guide_points_at_exist_in_the_workflow() -> None:
    workflow = (REPO / ".github" / "workflows" / "containers.yml").read_text()
    assert "Containers / package" in workflow
    assert "Build it again from a clone in another directory" in workflow
    assert 'echo "first : $first"' in workflow
    assert 'echo "second: $second"' in workflow
    for phrase in ("Containers / package", "Build it again from a clone in another directory"):
        assert phrase in TEXT
    assert "`first :`" in TEXT
    assert "`second:`" in TEXT


def test_every_message_in_the_error_table_is_in_the_script_or_a_tested_system_message() -> None:
    source = re.sub(r'"\s*\n\s*"', "", SCRIPT.read_text())
    from_system = {"Permission denied", "No space left on device", "extra file: .DS_Store"}
    rows = [
        line
        for line in TEXT.splitlines()
        if line.startswith("| `") and not line.startswith("| What the message")
    ]
    assert len(rows) >= 12
    for row in rows:
        first = row.split("|")[1]
        for fragment in re.findall(r"`([^`]+)`", first):
            assert fragment in from_system or fragment in source, fragment


def test_the_wall_tablet_part_names_the_three_controls_and_the_owner_rule() -> None:
    section = TEXT[TEXT.index("## Before you put it on a wall tablet") :]
    for needle in (
        "without administrator rights",
        "kiosk",
        "long-lived access token",
        "F13",
        "deactivate",
    ):
        assert needle in section
    assert "needs the owner of that home to say yes" in TEXT
    assert "not a task for an assistant or an agent" in TEXT


def test_the_guide_holds_no_details_of_a_real_home() -> None:
    assert not re.search(r"\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b", TEXT)
    assert not re.search(r"/(Users|home|Volumes)/", TEXT)
    assert not re.search(r"https?://(?!github\.com/wouterdamman/snugboard)", TEXT)
    for link in re.findall(r"\]\((?!http)([^)#]+)\)", TEXT):
        assert (GUIDE.parent / link).exists(), link
