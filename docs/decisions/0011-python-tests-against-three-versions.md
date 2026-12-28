# 0011: Python tests against the minimum, current and beta Home Assistant

- **Date:** 2026-12-28
- **Status:** accepted
- **Decided by:** the findings below, no vote. Only one route works on the minimum version

## Question

How do Python tests run against Home Assistant 2026.11.0, 2026.12.3 and the beta?

## Facts

Branch `proof/0.1.7-pytest`, folder `proof/0.1.7/`.

- **`pytest-homeassistant-custom-component` does not work on 2026.11.0.** The last release, 0.13.375 (2026-10-25), pins `homeassistant==2026.10.4`. Forced onto 2026.11.0 it stops before any test. First, it imports `httpx` before Home Assistant can replace it. With that order corrected, it imports `_clear_logger_overwrites`, which `homeassistant.components.logger` no longer exports. It was not tried on 2026.12.3.
- **pytest against a real container works.** The suite takes `--ha-version`, starts a disposable container with invented users, runs three tests and removes the container.

  | `--ha-version` | Version the instance reports | Result, repeated by the phase owner |
  |---|---|---|
  | `2026.11.0` | 2026.11.0 | 3 passed in 8.55 s |
  | `2026.12.3` | 2026.12.3 | 3 passed in 8.58 s |
  | `beta` | 2026.12.3 | 3 passed in 8.43 s |

- **Beta:** the image tag `beta` is the same image as 2026.12.3 today and reports version 2026.12.3. This proves the mechanism, not a newer beta.
- A deliberately wrong expectation turned the suite red (run by the engineer).

## Options

1. **Container route only.** Works on all three versions.
2. **`pytest-homeassistant-custom-component` for fast tests, containers for the rest.** Not possible on the minimum version today.
3. **The same package, forced onto another version.** Tried, fails.

## Result

Option 1. The tests in `tests/` use pytest against a disposable container, chosen by version. Logic that does not need Home Assistant, such as validation, stays in modules that plain pytest can test without a container.

Look at option 2 again when a release of the package covers our minimum version.

## Reason

It is the only route that is green on the minimum version. The best argument for the package: its tests run inside Home Assistant, so they can reach internals and errors that a test from outside cannot see.

**Not tested:** a beta newer than stable, a first run without the image on the machine, and use in CI (0.4).
