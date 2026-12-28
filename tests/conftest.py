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


def pytest_collection_modifyitems(config: pytest.Config, items: list[pytest.Item]) -> None:
    run_containers = bool(config.getoption("--ha-version"))
    skip = pytest.mark.skip(reason="container test: give --ha-version, for example 2026.12.3")
    for item in items:
        if "container" in item.path.parts:
            item.add_marker(pytest.mark.container)
            if not run_containers:
                item.add_marker(skip)
