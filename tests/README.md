# Python tests

- `tests/unit/`: logic that needs no Home Assistant (for example settings validation). Plain `uv run pytest`.
- `tests/unit/test_install_private.py` runs `scripts/install-private.py` on temporary folders: every refusal,
  an interruption at every step, rollback and remove.
- `tests/container/`: the integration on a disposable Home Assistant container, chosen with
  `uv run pytest --ha-version 2026.11.0` (or `2026.12.3`, or `beta`). Without `--ha-version` these tests
  are skipped. Decision [0011](../docs/decisions/0011-python-tests-against-three-versions.md).
- The container is named `snugboard-04-<version>`, bound to 127.0.0.1, uses invented users and is
  removed with its volumes at the end. The tool is podman, or docker when podman is missing
  (`SNUGBOARD_CONTAINER_CLI` overrides). One container at a time.
- `tests/container/test_live_panel.py` opens the panel in Chromium against that container (contract
  1.2): it reaches `live`, follows a change made from outside, turns `stale` on a restart and comes
  back without a reload, a harmless call arrives and a lock call without a confirmation does not.
  Its tests share one page and run top to bottom; the restart is near the end (`Ha.restart` in
  `conftest.py` keeps the other files working). The browser is driven by
  `tests/container/live_panel_driver.mjs` (the Playwright of `package.json`, JSON lines on
  stdin and stdout). It needs `pnpm build`, Node and `pnpm exec playwright install chromium`; without
  them it skips, but `SNUGBOARD_REQUIRE_BROWSER=1` (set in the container jobs) makes that a failure,
  and `SNUGBOARD_SKIP_LIVE_PANEL=<reason>` skips it on purpose. `tests/unit/test_live_panel_driver.py`
  tests the driver against a fake page, without a container.
- Tests live in `tests/` only. A `test_*.py` or `*_test.py` file elsewhere, or zero collected tests,
  turns `pnpm check:py` red.
