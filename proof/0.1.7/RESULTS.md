# 0.1.7 Python tests: results

Proof branch `proof/0.1.7-pytest`. Not merged. Machine: macOS (Darwin 27.3), Apple silicon, podman 6.2.1, Python 3.14.11, uv 0.14.0. Invented data only, containers bound to 127.0.0.1.

## Summary

| Part | Target | Result |
|---|---|---|
| A | PHACC 0.13.375 on HA 2026.11.0, one test | **FAILED** (import error, two causes, see below). Not run on 2026.12.3, because the rule was "only if it works on 2026.11.0". |
| B | Container suite (3 tests), `--ha-version` option | **GREEN** on 2026.11.0, 2026.12.3 and `beta` (3 passed each). Red run shown with a deliberately wrong expectation. |

Part B is the working route. PHACC 0.13.375 does not run against HA 2026.11.0 today, so the container harness is what this proof rests on.

## Part A: PHACC on HA 2026.11.0

Scratch and venv (not committed): `/private/tmp/claude-501/s/824179737377/scratchpad/eng-0.1.7/venv-2026-11-0`

### Commands

```sh
uv venv --python 3.14 venv-2026-11-0
source venv-2026-11-0/bin/activate
uv pip install --no-deps pytest-homeassistant-custom-component==0.13.375
printf 'homeassistant==2026.11.0\n' > overrides-2026-11-0.txt
uv pip install --override overrides-2026-11-0.txt pytest-homeassistant-custom-component==0.13.375
python -m pytest proof/0.1.7/part_a -p no:cacheprovider -s -q          # attempt 1
python -m pytest proof/0.1.7/part_a -p no:cacheprovider -p no:respx -s -q   # attempt 2 (guess, failed)
python proof/0.1.7/part_a/run_part_a.py                                # attempt 3 (source-based runner)
```

The `--override` file pins `homeassistant==2026.11.0` over PHACC's `homeassistant==2026.10.4`. uv accepted it.

### Resolved versions

- pytest-homeassistant-custom-component 0.13.375 (its other pins as listed in its metadata: pytest 9.0.3, pytest-asyncio 1.4.0, SQLAlchemy 2.0.54, respx 0.23.1, syrupy 6.1.1)
- homeassistant 2026.11.0
- probatio 0.13.0 (HA's validator), voluptuous 0.16.0 (pulled in as a dependency)
- httpx 0.29.0 and httpx2 2.14.0 (HA aliases httpx to httpx2)

### Exact result

Attempt 1 (log: `/private/tmp/claude-501/s/824179737377/scratchpad/eng-0.1.7/partA-run1.log`), a `RuntimeError` at plugin load, before any test:

```
RuntimeError: httpx was already imported; call `alias_httpx()` before any `import httpx`.
  File ".../pytest_homeassistant_custom_component/patch_json.py", line 13, in <module>
    from homeassistant.helpers import json as json_helper
  File ".../homeassistant/__init__.py", line 12, in <module>
    httpx2.alias_httpx()
```

Cause from the source:
- `pytest_homeassistant_custom_component/plugins.py:47` does `import respx` before any `homeassistant` import. respx imports httpx.
- `homeassistant/__init__.py:12` (HA 2026.11.0) calls `httpx2.alias_httpx()`, which must run before the first `import httpx`. `httpx2/_alias.py:51` refuses to run after httpx is loaded.

Attempt 2 (`-p no:respx`) was a guess after reading the trace. It did not help, because `plugins.py` imports respx directly. Same error.

Attempt 3, the one source-based correction: `proof/0.1.7/part_a/run_part_a.py` imports `homeassistant` before pytest loads plugins. This got past the httpx error. The next error (log: `partA-run3.log`):

```
ImportError: cannot import name '_clear_logger_overwrites' from 'homeassistant.components.logger'
  File ".../pytest_homeassistant_custom_component/common.py", line 54, in <module>
    from homeassistant.components.logger import (
```

Cause from the source: `_clear_logger_overwrites` is defined in `homeassistant/components/logger/helpers.py:83` in HA 2026.11.0 and is no longer exported by `components/logger/__init__.py`. PHACC `common.py:57` and `common.py:1814` still import it from the package. This is an API break between PHACC 0.13.375 (built for 2026.10.4) and HA 2026.11.0.

The correction allowance was used up at attempt 3. The second break is not fixed. Part A stays red. The next step would be a PHACC release for 2026.11.0, or a second fix in the throwaway venv (not done, to respect the one-correction rule).

Part A is not a proof for the beta or 2026.12.3 either: it was not run there.

Part A test files, committed for reproduction: `proof/0.1.7/part_a/` (`pytest.ini`, `conftest.py`, `test_entry_loads.py`, `run_part_a.py`). The test sets up the snugboard entry with `MockConfigEntry` and checks state `LOADED` and the panel, and never reached a test body.

## Part B: container suite

### Commands

```sh
uv venv --python 3.14 <scratch>/venv-partb
source <scratch>/venv-partb/bin/activate
uv pip install -r proof/0.1.7/requirements.txt
python -m pytest proof/0.1.7/tests -v -s -p no:cacheprovider --ha-version 2026.11.0
python -m pytest proof/0.1.7/tests -v -s -p no:cacheprovider --ha-version 2026.12.3
python -m pytest proof/0.1.7/tests -v -s -p no:cacheprovider --ha-version beta
```

Options: `--container-lock` (default: the lead's lock directory), `--scratch` (HA config folder), `--lock-timeout` (seconds to wait for the lock, default 3600).

Note on RTK: in this environment the RTK hook rewrites `pytest` and showed only `Pytest: No tests collected` for a run that collected 3 tests. The real output needed `rtk proxy` to show. The commands above are the plain form; if your shell has RTK, use `rtk proxy` in front to see full output.

Pinned: `requirements.txt` pins pytest 9.0.3 and its four dependencies (iniconfig 2.3.1, packaging 26.4, pluggy 1.7.0, pygments 2.21.1). The harness is standard library only.

### What the suite does

Session fixture `ha` (`tests/conftest.py`):
1. Takes the lock with `mkdir <lock>`, and checks `podman ps -a` for any `snugboard-01-*` name. If the lock is held or such a container runs, it releases the lock if it took it, then waits 15 s and retries.
2. Starts one container with the harness (`proof/harness/ha_harness.py`, `start_ha`), onboards the invented owner, adds the integration via the config flow, waits for the settings commands, creates the invented non-administrator, logs in.
3. Teardown in `finally`: removes the container and its volumes (`podman rm -f --volumes`), checks it is gone, releases the lock with `rmdir` (only because this run took it).

Tests (`tests/test_snugboard_proof.py`):
- `test_entry_loads_and_panel_is_registered`: `config_entries/get_single` reports state `loaded`; `get_panels` contains `snugboard` for the owner and for the non-administrator.
- `test_running_instance_reports_version_and_image`: prints the version the running instance reports (`GET /api/config`) and the image name and ID from podman. Asserts the version equals the requested one for numeric versions.
- `test_non_admin_saves_own_layer_and_is_refused_on_house`: owner saves the house layer; the non-administrator saves their own layer and reads both layers; the non-administrator's house save is refused with `unauthorized` (HA `require_admin`, `websocket_api/decorators.py:65`), and the house layer is unchanged.

### Observed output

2026.11.0 (log `/private/tmp/claude-501/s/824179737377/scratchpad/eng-0.1.7/partB-2026-11-0.log`):
```
REQUESTED_VERSION=2026.11.0 RUNNING_VERSION=2026.11.0 IMAGE=ghcr.io/home-assistant/home-assistant:2026.11.0 938424ebc5e79593a10d7093c20a008d441c4d9278fb313b99c87f3a899e6e78
container snugboard-01-2026-11-0 removed: True
container lock released: .../lead-0.1/container.lock
============================== 3 passed in 8.41s ===============================
```

2026.12.3 (log `partB-2026-12-3.log`):
```
REQUESTED_VERSION=2026.12.3 RUNNING_VERSION=2026.12.3 IMAGE=ghcr.io/home-assistant/home-assistant:2026.12.3 1d6e2bce6772e9de4e4e9452168a1f3ed1b0124a0ee56b50ed83f53dea4e87c7
container snugboard-01-2026-12-3 removed: True
============================== 3 passed in 8.45s ===============================
```

beta (log `partB-beta.log`):
```
REQUESTED_VERSION=beta RUNNING_VERSION=2026.12.3 IMAGE=ghcr.io/home-assistant/home-assistant:beta 1d6e2bce6772e9de4e4e9452168a1f3ed1b0124a0ee56b50ed83f53dea4e87c7
container snugboard-01-beta removed: True
============================== 3 passed in 8.45s ===============================
```

The beta line shows the instance reports 2026.12.3 and the image ID is the same as 2026.12.3 (1d6e2bce6772). This is one fact about today's beta image. It is not a test of a newer beta, and none exists today.

### Run time

Wall time per version (`time` around pytest, including container start, onboarding, the three tests and teardown), warm image, one container at a time:
- 2026.11.0: 8.56 s
- 2026.12.3: 8.60 s
- beta: 8.61 s

The cold-pull time was not measured, because the images were already local.

### Red run

Done once on 2026.12.3 with the non-admin test's expected code temporarily changed to `not_allowed` (not committed). Result: `1 failed, 2 deselected in 8.33s`, with:

```
E   AssertionError: {'error': {'code': 'unauthorized', 'message': 'Unauthorized'}, 'id': 3, 'success': False, 'type': 'result'}
E   assert 'unauthorized' == 'not_allowed'
proof/0.1.7/tests/test_snugboard_proof.py:64: AssertionError
```

The test file was restored from a copy and checked with `cmp`, so the committed version is unchanged. Log: `partB-red-2026-12-3.log`.

## What does not work

- PHACC 0.13.375 on HA 2026.11.0: two breaks (httpx alias order in PHACC's plugins.py, and the removed logger export). Part A is red.
- Part B does not use PHACC. It needs only a container and the HTTP and websocket API.

## What was not tested

- Part A on 2026.12.3 (not run, because Part A failed on 2026.11.0).
- A newer beta than the one that exists today (2026.12.3 image).
- The rest of the 0.1.3 proof (reload, subscribe, store file shape, validation paths): only the three tests above. The panel's visible UI and the frontend were not tested.
- Cold start of the container from a fresh image pull.
- The AI route (0.1.4) and other phases.
- Parallel use: one container at a time, as the rules say.

## Lock and containers

- At the start, `lead-0.1/container.lock` existed and a `snugboard-01-2026-11-0` container was running. Neither was mine. I did not touch them, and the lock was free when the Part B fixture ran. The lock was taken and released by my runs (the log lines show it).
- After the last run: `podman ps -a` shows only `home-finance-dex-1`, `home-finance-db-1` and `ha-mirror`. The lock directory does not exist.
- The podman machine was not changed or restarted.
