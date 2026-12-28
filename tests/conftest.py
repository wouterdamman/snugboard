"""Shared pytest options. Container tests run only with --ha-version."""

from __future__ import annotations

import pytest


def pytest_addoption(parser: pytest.Parser) -> None:
    group = parser.getgroup("snugboard")
    group.addoption(
        "--ha-version",
        default=None,
        help="Home Assistant image tag for the container tests: 2026.11.0, 2026.12.3 or beta",
    )
    group.addoption(
        "--rehearsal",
        action="store_true",
        default=False,
        help="run only the install rehearsal (0.7.2); it needs the two packages from "
        "scripts/build-rehearsal-packages.sh",
    )


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    run_containers = bool(config.getoption("--ha-version"))
    skip = pytest.mark.skip(reason="container test: give --ha-version, for example 2026.12.3")
    rehearsal = bool(config.getoption("--rehearsal"))
    skip_rehearsal = pytest.mark.skip(reason="the install rehearsal runs only with --rehearsal")
    skip_others = pytest.mark.skip(reason="--rehearsal runs only the install rehearsal")
    for item in items:
        if "container" in item.path.parts:
            item.add_marker(pytest.mark.container)
            is_rehearsal = item.path.name == "test_install_rehearsal.py"
            if not run_containers:
                item.add_marker(skip)
            elif is_rehearsal and not rehearsal:
                # One container at a time: the rehearsal has its own container and its own job.
                item.add_marker(skip_rehearsal)
            elif rehearsal and not is_rehearsal:
                item.add_marker(skip_others)
