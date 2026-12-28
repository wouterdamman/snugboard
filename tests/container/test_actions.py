"""The actions for AI agents (contract 0.1, section 6). The caller uses its own access."""

from __future__ import annotations

from typing import Any

import ha_harness as h
import pytest

URL_VALIDATE = "/api/services/snugboard/validate_settings?return_response"
URL_SAVE = "/api/services/snugboard/save_settings?return_response"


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
    result = ha.inst.rest(
        "POST",
        URL_SAVE,
        body={"layer": "user", "settings": {"theme": "white"}},
        token=ha.guest.access_token,
    )
    assert result["service_response"] == {"version": 1}
    guest_ws = ha.inst.ws(ha.guest.access_token)
    try:
        layers = guest_ws.send({"type": "snugboard/settings/get"})["result"]
    finally:
        guest_ws.close()
    assert layers["user"] == {"theme": "white"}


def test_non_admin_is_refused_on_the_house_layer(ha: Any) -> None:
    with pytest.raises(h.HttpError) as error:
        ha.inst.rest(
            "POST",
            URL_SAVE,
            body={"layer": "house", "settings": {"theme": "black"}},
            token=ha.guest.access_token,
        )
    assert error.value.status == 401


def test_invalid_settings_name_every_path_and_reason(ha: Any) -> None:
    with pytest.raises(h.HttpError) as error:
        ha.inst.rest(
            "POST",
            URL_SAVE,
            body={"layer": "user", "settings": {"theme": "neon", "text_scale": 5}},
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
            body={"layer": "user", "settings": {}, "user_id": "someone-else"},
            token=ha.owner.access_token,
        )
    assert error.value.status == 400
