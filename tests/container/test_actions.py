"""The actions for AI agents (contract 2.1, section 4). The caller uses its own access."""

from __future__ import annotations

from typing import Any

import ha_harness as h
import pytest

URL_GET = "/api/services/snugboard/get_settings?return_response"
URL_VALIDATE = "/api/services/snugboard/validate_settings?return_response"
URL_SAVE = "/api/services/snugboard/save_settings?return_response"


def current(ha: Any, session: Any) -> Any:
    """What the action gives this user: the layers and the revisions."""
    result = ha.inst.rest("POST", URL_GET, body={}, token=session.access_token)
    return result["service_response"]


def test_validate_returns_the_error_list(ha: Any) -> None:
    result = ha.inst.rest(
        "POST",
        URL_VALIDATE,
        body={"layer": "user", "settings": {"theme": "neon"}},
        token=ha.guest.access_token,
    )
    response = result["service_response"]
    assert response["valid"] is False
    assert response["errors"][0]["path"] == "/theme"


def test_user_saves_the_own_layer_through_the_action(ha: Any) -> None:
    revision = current(ha, ha.guest)["revisions"]["user"]
    result = ha.inst.rest(
        "POST",
        URL_SAVE,
        body={"layer": "user", "settings": {"text_scale": 110}, "base_revision": revision},
        token=ha.guest.access_token,
    )
    assert result["service_response"]["revision"] == revision + 1
    assert result["service_response"]["not_applied"] == ["/text_scale"]
    assert current(ha, ha.guest)["user"] == {"text_scale": 110}
    # The same message again is an old copy now: nothing is overwritten.
    with pytest.raises(h.HttpError) as error:
        ha.inst.rest(
            "POST",
            URL_SAVE,
            body={"layer": "user", "settings": {}, "base_revision": revision},
            token=ha.guest.access_token,
        )
    assert error.value.status == 400
    assert "conflict" in error.value.body


def test_non_admin_is_refused_on_the_house_layer(ha: Any) -> None:
    with pytest.raises(h.HttpError) as error:
        ha.inst.rest(
            "POST",
            URL_SAVE,
            body={"layer": "house", "settings": {"theme": "black"}, "base_revision": 0},
            token=ha.guest.access_token,
        )
    # 400, not 401: Home Assistant counts a 401 as a failed login (fact F11).
    assert error.value.status == 400
    assert "administrator" in error.value.body


def test_refused_house_writes_do_not_ban_the_address(ha: Any) -> None:
    """The container runs with login_attempts_threshold: 3 (conftest). Six refused writes by a
    normal user, over REST and over the WebSocket, must not lock anyone out, the owner included."""
    for _ in range(6):
        with pytest.raises(h.HttpError) as error:
            ha.inst.rest(
                "POST",
                URL_SAVE,
                body={"layer": "house", "settings": {"theme": "black"}, "base_revision": 0},
                token=ha.guest.access_token,
            )
        assert error.value.status == 400
    guest_ws = ha.inst.ws(ha.guest.access_token)
    try:
        for _ in range(6):
            refused = h.save_settings(guest_ws, "house", {"theme": "black"})
            assert refused["error"]["code"] == "unauthorized"
    finally:
        guest_ws.close()
    # Still no ban: the owner can call over REST and open a new WebSocket.
    result = ha.inst.rest(
        "POST",
        URL_VALIDATE,
        body={"layer": "user", "settings": {"theme": "white"}},
        token=ha.owner.access_token,
    )
    assert result["service_response"]["valid"] is True
    owner_ws = ha.inst.ws(ha.owner.access_token)
    owner_ws.close()
    assert "Login attempt or request with invalid authentication" not in ha.inst.logs()


def test_invalid_settings_name_every_path_and_reason(ha: Any) -> None:
    with pytest.raises(h.HttpError) as error:
        ha.inst.rest(
            "POST",
            URL_SAVE,
            body={
                "layer": "user",
                "settings": {"theme": "neon", "text_scale": 5},
                "base_revision": 0,
            },
            token=ha.owner.access_token,
        )
    assert error.value.status == 400
    assert "/theme:" in error.value.body
    assert "/text_scale:" in error.value.body


def test_an_unknown_field_is_refused(ha: Any) -> None:
    with pytest.raises(h.HttpError) as error:
        ha.inst.rest(
            "POST",
            URL_SAVE,
            body={"layer": "user", "settings": {}, "base_revision": 0, "user_id": "someone-else"},
            token=ha.owner.access_token,
        )
    assert error.value.status == 400
