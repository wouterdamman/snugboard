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
          base_revision: 0
        continue_on_error: true
# Started by a person: the access of that person counts (threat model, F1).
script:
  snugboard_test_save_house:
    alias: Snugboard test save house
    sequence:
      - action: snugboard.get_settings
        response_variable: current
      - action: snugboard.save_settings
        data:
          layer: house
          settings:
            theme: white
          base_revision: "{{ current.revisions.house }}"
"""

# Invented entities for test_live_panel.py: the panel in a browser against this container. Plain
# YAML, so nothing has to be created by hand. `live_restart` has an initial state, so after a
# restart it is "off" again whatever it was before: that tells a fresh state from a stale one.
# The recorder commits every second so that history has rows soon; the lock is a template lock
# that follows `live_lock_backing`, so a lock call that was sent would be seen there.
#
# `Live code lock` has a code, like a real one (contract 1.9, section 9). Home Assistant's template
# lock does not check a code itself: it checks nothing but the format (`code_format`, a regular
# expression: lock/entity.py `add_default_code`) and gives the code to the action as the variable
# `code` (template/lock.py `async_unlock`, `async_lock`). So the action decides, and here it stops
# at a condition: a wrong code changes nothing. The state is a template, never optimistic: an
# optimistic template lock changes its state before its action runs (template/lock.py, the lines
# with `_attr_assumed_state`), which would show "unlocked" for a wrong code. The code is invented.
#
# `Live temperature` is a template sensor with a class and a unit; the test changes the number it
# follows (`live_temperature_source`) from outside, a few times, and reads the numeric history.
LIVE_PANEL_CONFIGURATION = """\
recorder:
  commit_interval: 1
history:
energy:
input_boolean:
  live_outside:
    name: Live outside
  live_call:
    name: Live call
  live_restart:
    name: Live restart
    initial: false
  live_lock_backing:
    name: Live lock backing
  live_group_a:
    name: Live group a
  live_group_b:
    name: Live group b
  live_code_lock_backing:
    name: Live code lock backing
input_number:
  live_temperature_source:
    name: Live temperature source
    min: -50
    max: 100
    step: 0.1
    initial: 20
    unit_of_measurement: "\\u00b0C"
group:
  live_group:
    name: Live group
    entities:
      - input_boolean.live_group_a
      - input_boolean.live_group_b
template:
  - lock:
      - name: Live lock
        state: "{{ is_state('input_boolean.live_lock_backing', 'on') }}"
        lock:
          - action: input_boolean.turn_on
            target:
              entity_id: input_boolean.live_lock_backing
        unlock:
          - action: input_boolean.turn_off
            target:
              entity_id: input_boolean.live_lock_backing
      - name: Live code lock
        code_format: "^[a-z0-9-]{6,32}$"
        state: >-
          {{ 'locked' if is_state('input_boolean.live_code_lock_backing', 'on')
             else 'unlocked' }}
        lock:
          - condition: template
            value_template: "{{ code == 'gate-4417-ok' }}"
          - action: input_boolean.turn_on
            target:
              entity_id: input_boolean.live_code_lock_backing
        unlock:
          - condition: template
            value_template: "{{ code == 'gate-4417-ok' }}"
          - action: input_boolean.turn_off
            target:
              entity_id: input_boolean.live_code_lock_backing
  - sensor:
      - name: Live temperature
        device_class: temperature
        unit_of_measurement: "\\u00b0C"
        state_class: measurement
        availability: "{{ has_value('input_number.live_temperature_source') }}"
        state: "{{ states('input_number.live_temperature_source') | float }}"
"""


@dataclass
class Ha:
    version: str
    inst: h.HaInstance
    owner: h.Session
    owner_ws: h.WsClient
    guest: h.Session
    entry_id: str

    def restart(self) -> None:
        """Restart the container and give every later test a working owner connection.

        A restart kills `owner_ws`, which every test shares. This opens a new one and waits until
        the integration answers again, so a test may restart without breaking the ones after it,
        in whatever order they run. The tokens survive a restart (they are in /config).
        """
        self.owner_ws.close()
        self.inst.restart()
        self.owner_ws = h.wait_for(
            self._open_owner_ws,
            timeout=180,
            interval=2,
            what="the owner connection after a restart",
        )

    def _open_owner_ws(self) -> h.WsClient | None:
        ws: h.WsClient | None = None
        try:
            ws = self.inst.ws(self.owner.access_token)
            if ws.send({"type": SETTINGS_PREFIX + "get"}).get("success"):
                return ws
        except h.HarnessError, OSError:
            pass
        if ws is not None:
            ws.close()
        return None


@pytest.fixture(scope="session")
def ha(request: pytest.FixtureRequest) -> Iterator[Ha]:
    version = request.config.getoption("--ha-version")
    if not version:
        pytest.skip("needs --ha-version")
    owner_ws: h.WsClient | None = None
    ha_state: Ha | None = None
    inst: h.HaInstance | None = None
    # Not TemporaryDirectory: the container (root) writes files here that the runner user may
    # not remove, and a failed cleanup must not turn a green test red.
    scratch = tempfile.mkdtemp(prefix="snugboard-ha-")
    try:
        inst = h.start_ha(
            version,
            Path(scratch),
            extra_configuration=NO_USER_AUTOMATION + LIVE_PANEL_CONFIGURATION,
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
        ha_state = Ha(version, inst, owner, owner_ws, guest, entry_id)
        yield ha_state
    finally:
        # A test may have restarted the container and replaced the connection (Ha.restart).
        if ha_state is not None:
            ha_state.owner_ws.close()
        elif owner_ws is not None:
            owner_ws.close()
        if inst is not None:
            inst.stop()
        shutil.rmtree(scratch, ignore_errors=True)
