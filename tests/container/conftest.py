"""One disposable Home Assistant container per pytest run (decision 0011).

The version comes from --ha-version. The session fixture starts one container
named snugboard-04-<version> with invented users, adds the integration, and
removes the container and its volumes at the end, also when the run fails.
Nothing in here talks to any other Home Assistant.
"""

from __future__ import annotations

import shutil
import tempfile
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

import ha_harness as h
import pytest

DOMAIN = "snugboard"
SETTINGS_PREFIX = "snugboard/settings/"

# An automation without a user: it fires every 10 seconds and tries to write the
# house layer. Used by test_no_user_house.py (decision 0009).
NO_USER_AUTOMATION = """\
automation:
  - id: snugboard_test_no_user_house
    alias: Snugboard test no user house
    triggers:
      - trigger: time_pattern
        seconds: "/10"
    actions:
      - action: snugboard.save_settings
        data:
          layer: house
          settings:
            theme: pastel
        continue_on_error: true
  - id: review_flag_house
    alias: Review flag house
    triggers:
      - trigger: state
        entity_id: input_boolean.review_flag
    actions:
      - action: snugboard.save_settings
        data:
          layer: house
          settings:
            theme: pastel
        continue_on_error: true
input_boolean:
  review_flag:
    name: Review flag
script:
  review_save_user:
    sequence:
      - action: snugboard.save_settings
        data:
          layer: user
          settings:
            theme: grey
  review_save_house:
    sequence:
      - action: snugboard.save_settings
        data:
          layer: house
          settings:
            theme: white
"""


def pytest_terminal_summary(terminalreporter: pytest.TerminalReporter) -> None:
    """Fable review: print the observations of tests/container/test_review_fable.py."""
    import review_notes

    if review_notes.NOTES:
        terminalreporter.section("Fable review notes")
        for line in review_notes.NOTES:
            terminalreporter.write_line(line)


@dataclass
class Ha:
    version: str
    inst: h.HaInstance
    owner: h.Session
    owner_ws: h.WsClient
    guest: h.Session
    entry_id: str


@pytest.fixture(scope="session")
def ha(request: pytest.FixtureRequest) -> Iterator[Ha]:
    version = request.config.getoption("--ha-version")
    if not version:
        pytest.skip("needs --ha-version")
    owner_ws: h.WsClient | None = None
    inst: h.HaInstance | None = None
    # Not TemporaryDirectory: the container (root) writes files here that the runner user may
    # not remove, and a failed cleanup must not turn a green test red.
    scratch = tempfile.mkdtemp(prefix="snugboard-ha-")
    try:
        inst = h.start_ha(
            version,
            Path(scratch),
            extra_configuration=NO_USER_AUTOMATION,
            # Bans an address after 3 failed logins, so a test notices any refusal that counts
            # as one (fact F11). Every test below must still pass with it on.
            http_configuration="  login_attempts_threshold: 3\n",
        )
        owner = h.onboard(inst)
        owner_ws = inst.ws(owner.access_token)
        entry_id = inst.add_integration(owner.access_token, DOMAIN)
        # Entry setup runs in the background after the flow returns.
        h.wait_for(
            lambda: owner_ws.send({"type": SETTINGS_PREFIX + "get"}).get("success"),
            timeout=120,
            interval=1,
            what="settings commands registered",
        )
        h.create_non_admin_user(owner_ws)
        guest = h.login(inst, h.GUEST_USERNAME, h.GUEST_PASSWORD)
        yield Ha(version, inst, owner, owner_ws, guest, entry_id)
    finally:
        if owner_ws is not None:
            owner_ws.close()
        if inst is not None:
            inst.stop()
        shutil.rmtree(scratch, ignore_errors=True)
