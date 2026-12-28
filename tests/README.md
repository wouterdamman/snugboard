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
- Tests live in `tests/` only. A `test_*.py` or `*_test.py` file elsewhere, or zero collected tests,
  turns `pnpm check:py` red.
