"""Runs tests/container/inside/settings_cases.py with the Python of the container (contract 2.1,
section 7): the store and the commands against the real classes of this version of Home Assistant.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

CASES = Path(__file__).parent / "inside/settings_cases.py"


def test_the_settings_cases_pass_in_this_version_of_home_assistant(ha: Any) -> None:
    code, output = ha.inst.run_inside(CASES, "/config")
    assert code == 0, output[-20_000:]
    ran = re.search(r"^Ran (\d+) tests", output, re.MULTILINE)
    # Every case of the file ran: a file that finds nothing is green too.
    written = len(re.findall(r"^    async def test_", CASES.read_text(encoding="utf-8"), re.M))
    assert ran is not None
    assert int(ran[1]) == written, output[-2000:]
    assert "skipped" not in output.splitlines()[-1]
