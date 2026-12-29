"""The comparison of the install rehearsal must be able to fail (0.7.2)."""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from typing import Any

_PATH = Path(__file__).resolve().parents[1] / "container" / "rehearsal_lib.py"
_SPEC = importlib.util.spec_from_file_location("snugboard_rehearsal_lib", _PATH)
assert _SPEC is not None
assert _SPEC.loader is not None
lib: Any = importlib.util.module_from_spec(_SPEC)
sys.modules["snugboard_rehearsal_lib"] = lib
_SPEC.loader.exec_module(lib)


def state() -> dict[str, Any]:
    return {
        "api": {"dashboard": {"views": [{"cards": [{"type": "markdown", "content": "a"}]}]}},
        "files": {"lovelace": '{"data": 1}', "lovelace_resources": "[]"},
    }


def test_the_same_state_has_no_difference() -> None:
    assert lib.diff_states(state(), state()) == []


def test_a_changed_card_is_found_in_the_api_and_the_file() -> None:
    changed = state()
    changed["api"]["dashboard"]["views"][0]["cards"][0]["content"] = "b"
    changed["files"]["lovelace"] = '{"data": 2}'
    assert lib.diff_states(state(), changed) == ["api.dashboard changed", "files.lovelace changed"]


def test_a_missing_and_an_extra_part_are_found() -> None:
    changed = state()
    del changed["files"]["lovelace_resources"]
    changed["files"]["lovelace.extra"] = "{}"
    assert lib.diff_states(state(), changed) == [
        "files.lovelace.extra appeared",
        "files.lovelace_resources is gone",
    ]


def test_users_are_compared_without_their_tokens() -> None:
    auth: dict[str, Any] = {
        "data": {
            "users": [
                {"id": "b", "name": "Two", "group_ids": ["system-users"], "is_owner": False},
                {"id": "a", "name": "One", "group_ids": ["system-admin"], "is_owner": True},
            ],
            "refresh_tokens": [{"id": "t1"}],
        }
    }
    users = lib.users_from_auth_file(json.dumps(auth))
    assert [u["id"] for u in users] == ["a", "b"]
    auth["data"]["refresh_tokens"] = [{"id": "t2"}]
    assert lib.users_from_auth_file(json.dumps(auth)) == users
    auth["data"]["users"][0]["name"] = "Renamed"
    assert lib.users_from_auth_file(json.dumps(auth)) != users


def test_the_log_check_ignores_information_and_flags_the_rest() -> None:
    log = "\n".join(
        [
            "2026-12-28 10:00:00.000 INFO (MainThread) [x] snugboard setup done",
            "2026-12-28 10:00:01.000 WARNING (MainThread) [loader] We found a custom integration "
            "snugboard which has not been tested by Home Assistant",
            "2026-12-28 10:00:02.000 ERROR (MainThread) [x] Error setting up snugboard",
            '  File "/config/custom_components/snugboard/__init__.py", line 3',
            "2026-12-28 10:00:03.000 ERROR (MainThread) [x] something else entirely",
        ]
    )
    loose = lib.log_problems(log, strict=False)
    assert len(loose) == 2  # the error and the traceback line, not the notice
    strict = lib.log_problems(log, strict=True)
    assert len(strict) == 3  # the notice counts too
    assert lib.log_problems("nothing here", strict=True) == []


def test_the_dashboards_are_ready_only_when_home_assistant_has_loaded_them() -> None:
    """The order of Home Assistant 2026.12.3: the list command appears last."""
    stages = [
        {},
        {"lovelace/resources": True},  # the config command answers here, with config_not_found
        {"lovelace/resources": True, "lovelace/config": False},
        {"lovelace/resources": False, "lovelace/dashboards/list": True},
        {"lovelace/resources": True, "lovelace/config": True, "lovelace/dashboards/list": True},
    ]
    ready = [
        lib.dashboards_ready(lambda message, now=now: {"success": now.get(message["type"], False)})
        for now in stages
    ]
    assert ready == [False, False, False, False, True]
