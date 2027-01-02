"""What the Energy page asks (contract 3.3d, section 1), by a user who is no administrator.

The page sends three commands that only read. Their answers are checked for the fields that
`frontend/src/home/energy-prefs.ts` and `energy.ts` use. The meters are invented.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any

import ha_harness as h

METER = "demo:from_grid"
SOURCES = [
    {
        "type": "grid",
        "stat_energy_from": METER,
        "stat_energy_to": None,
        "stat_rate": "sensor.live_temperature",
        "cost_adjustment_day": 0,
    }
]


def test_a_normal_user_may_read_energy_and_not_change_it(ha: Any) -> None:
    guest = ha.inst.ws(ha.guest.access_token)
    owner = ha.inst.ws(ha.owner.access_token)
    try:
        # Nobody set up energy yet: the page takes this as "no meters".
        empty = guest.send({"type": "energy/get_prefs"})
        assert empty["success"] is False
        assert empty["error"]["code"] == "not_found"

        refused = guest.send({"type": "energy/save_prefs", "energy_sources": []})
        assert refused["error"]["code"] == "unauthorized"

        owner.call("energy/save_prefs", energy_sources=SOURCES)
        (grid,) = guest.call("energy/get_prefs")["energy_sources"]
        assert {key: grid[key] for key in ("type", "stat_energy_from", "stat_rate")} == {
            key: SOURCES[0][key] for key in ("type", "stat_energy_from", "stat_rate")
        }

        # Half a kWh in each of the last six hours.
        hour = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
        owner.call(
            "recorder/import_statistics",
            metadata={
                "has_mean": False,
                "has_sum": True,
                "name": "From the grid",
                "source": "demo",
                "statistic_id": METER,
                "unit_class": "energy",
                "unit_of_measurement": "kWh",
            },
            stats=[
                {"start": (hour - timedelta(hours=7 - step)).isoformat(), "sum": step / 2}
                for step in range(7)
            ],
        )

        def rows() -> Any:
            answer = guest.call(
                "recorder/statistics_during_period",
                start_time=(hour - timedelta(hours=6)).isoformat(),
                end_time=hour.isoformat(),
                statistic_ids=[METER],
                period="hour",
                types=["change"],
                units={"power": "kW", "energy": "kWh"},
            )
            found = answer.get(METER, [])
            return found if len(found) == 6 else None

        line = h.wait_for(rows, timeout=30, interval=1, what="the imported statistics")
        assert [row["change"] for row in line] == [0.5] * 6
        # Milliseconds, as the page reads them.
        assert line[0]["start"] == int((hour - timedelta(hours=6)).timestamp() * 1000)

        # The averages of a power sensor: the same command, in steps of five minutes.
        power = guest.call(
            "recorder/statistics_during_period",
            start_time=(hour - timedelta(hours=1)).isoformat(),
            statistic_ids=["sensor.live_temperature"],
            period="5minute",
            types=["mean"],
            units={"power": "kW", "energy": "kWh"},
        )
        assert isinstance(power, dict)

        today = guest.call(
            "recorder/statistic_during_period",
            statistic_id=METER,
            calendar={"period": "day"},
            types=["change"],
            units={"energy": "kWh"},
        )
        # Just after midnight there is nothing of today yet.
        since = hour.hour
        expected = min(since, 6) / 2
        assert (today.get("change") or 0) == expected
    finally:
        guest.close()
        owner.close()
