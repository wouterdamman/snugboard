# 0011: Python tests against the minimum, current and beta Home Assistant

- **Date:** 2026-12-28
- **Status:** proposed, not complete
- **Decided by:** a vote

## Question

How do Python tests run against Home Assistant 2026.11.0, 2026.12.3 and the beta?

## Facts (task 0.1.7 was not finished: its engineer was stopped before doing any work)

- `pytest-homeassistant-custom-component` last release is 0.13.375 (2026-10-25). Its PyPI metadata pins `homeassistant==2026.10.4`, requires Python 3.14 and `pytest==9.0.3`. A hard pin on 2026.10.4 means it does not cover 2026.11.0 or 2026.12.3. Whether it runs when forced onto those versions (`--no-deps`) was not tried.
- A real container route works and is proven in other tasks: the harness `proof/harness/ha_harness.py` on branch `proof/0.1.1-panel` starts a disposable container of any image tag, onboards, adds the integration and talks WebSocket and REST. The runs for 0.1.1, 0.1.3 and 0.1.4 are green on 2026.11.0 and 2026.12.3 this way. They are Python scripts, not yet pytest tests.
- Beta: the image `ghcr.io/home-assistant/home-assistant:beta` has the same image ID as `2026.12.3` and reports version 2026.12.3 today (2026-12-28). No beta newer than stable exists, so a green test on a newer beta cannot be shown; the mechanism is the image tag `beta`.
- One container at a time: the podman machine has 2 GiB.

## Options

1. **Container route only.** Tests are pytest tests that use the harness against an image tag. Covers all three versions, slower (about 30 to 60 seconds per start).
2. **PHACC for fast tests, container for the minimum and beta.** Faster loop, two tools, and PHACC lags a month behind core.
3. **PHACC with the Home Assistant version forced** (`--no-deps`). Unproven.

## Votes

Open. Needs the rest of 0.1.7 first: forced-version attempt, one pytest on each version, and a `--ha-version beta` run.
