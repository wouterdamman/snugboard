"""The decision to start a container, tested without any container (decision 0011)."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

import pytest

_PATH = Path(__file__).resolve().parents[1] / "container" / "ha_harness.py"
_SPEC = importlib.util.spec_from_file_location("snugboard_ha_harness", _PATH)
assert _SPEC is not None
assert _SPEC.loader is not None
harness = importlib.util.module_from_spec(_SPEC)
sys.modules["snugboard_ha_harness"] = harness
_SPEC.loader.exec_module(harness)

GIB = 2**30


def test_starts_when_nothing_runs_and_memory_is_enough() -> None:
    harness.check_can_start(["home-finance-db-1", "ha-mirror"], 2 * GIB)


def test_refuses_when_a_snugboard_container_runs() -> None:
    with pytest.raises(harness.HarnessError, match="another snugboard container is running"):
        harness.check_can_start(["snugboard-04-2026-12-3"], 2 * GIB)


def test_any_snugboard_prefix_counts_not_only_ours() -> None:
    with pytest.raises(harness.HarnessError, match="snugboard-01-2026-11-0"):
        harness.check_can_start(["snugboard-01-2026-11-0"], 2 * GIB)


def test_refuses_when_memory_is_short() -> None:
    with pytest.raises(harness.HarnessError, match="memory available"):
        harness.check_can_start([], harness.MIN_AVAILABLE_BYTES - 1)


def test_starts_at_exactly_the_limit() -> None:
    harness.check_can_start([], harness.MIN_AVAILABLE_BYTES)


def test_refuses_when_memory_cannot_be_measured() -> None:
    with pytest.raises(harness.HarnessError, match="could not be measured"):
        harness.check_can_start([], None)


def test_the_memory_limit_has_no_extra_swap_and_ours_is_killed_first() -> None:
    assert harness.MEMORY_LIMIT == "800m"
    assert harness.OOM_SCORE_ADJ == "1000"


def test_a_second_run_cannot_take_the_lock(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(harness, "LOCK_FILE", tmp_path / "locks" / "ha.lock")
    first = harness.acquire_run_lock()
    try:
        with pytest.raises(harness.HarnessError, match="holds the container lock"):
            harness.acquire_run_lock()
    finally:
        import os

        os.close(first)  # closing frees the lock, as when the process dies
    os_fd = harness.acquire_run_lock()
    import os

    os.close(os_fd)
