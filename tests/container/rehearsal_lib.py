"""Pure helpers of the install rehearsal (0.7.2), tested without a container.

A "state" is what must not change while Snugboard is installed, upgraded, rolled back and
removed: the existing dashboards, their resources, the users and one setting of Home Assistant
(the language; configuration.yaml sets the name, not this). Each is taken once from the API and
once from the files in .storage.
"""

from __future__ import annotations

import json
from typing import Any

# Files in .storage that belong to the dashboards. Read in full.
DASHBOARD_FILE_PREFIXES = ("lovelace",)
# A line about Snugboard in the Home Assistant log that is only information.
QUIET_LEVELS = (" INFO ", " DEBUG ")
# Home Assistant says this for every custom integration it loads, ours included.
KNOWN_NOTICE = "which has not been tested by Home Assistant"


def users_from_auth_file(text: str) -> list[dict[str, Any]]:
    """The users in .storage/auth, without the tokens that change at every login."""
    users = json.loads(text)["data"]["users"]
    keep = ("id", "name", "group_ids", "is_owner", "is_active", "system_generated", "local_only")
    return sorted(({k: u.get(k) for k in keep} for u in users), key=lambda u: str(u["id"]))


def usernames_from_provider_file(text: str) -> list[str]:
    users = json.loads(text)["data"]["users"]
    return sorted(str(u["username"]) for u in users)


def language_from_core_config(text: str) -> str:
    return str(json.loads(text)["data"]["language"])


def diff_states(before: dict[str, Any], after: dict[str, Any]) -> list[str]:
    """Names of the parts that differ, as 'api.<part>' or 'files.<part>'. Empty means the same."""
    problems: list[str] = []
    for section in sorted(set(before) | set(after)):
        left = before.get(section, {})
        right = after.get(section, {})
        for part in sorted(set(left) | set(right)):
            if part not in right:
                problems.append(f"{section}.{part} is gone")
            elif part not in left:
                problems.append(f"{section}.{part} appeared")
            elif left[part] != right[part]:
                problems.append(f"{section}.{part} changed")
    return problems


def log_problems(text: str, *, strict: bool) -> list[str]:
    """Lines of a Home Assistant log that mention Snugboard and are not just information.

    strict: any such line counts (used after the removal). Otherwise only errors, criticals and
    traceback lines count, so that the notice about custom integrations does not fail a step.
    """
    found: list[str] = []
    for line in text.splitlines():
        lowered = line.lower()
        if "snugboard" not in lowered:
            continue
        if any(level in line for level in QUIET_LEVELS):
            continue
        if strict or (KNOWN_NOTICE not in line and " WARNING " not in line):
            found.append(line)
    return found


def fully_started(config: dict[str, Any]) -> bool:
    """True when Home Assistant says that its start is complete (/api/config, "state").

    It answers HTTP and most commands much earlier. A stop before this point is not a clean stop:
    Home Assistant listens to SIGTERM only after its start (core.py, async_run), so a container
    restart then kills it, and everything it was still going to write is lost.
    """
    return config.get("state") == "RUNNING"


def dashboards_saved(listed: list[dict[str, Any]], file: str | None) -> bool:
    """True when .storage/lovelace_dashboards holds the same dashboards as the API lists.

    Home Assistant writes that list 10 seconds after a change (helpers/collection.py, SAVE_DELAY).
    """
    if file is None:
        return False
    saved = json.loads(file)["data"]["items"]
    return sorted(str(d.get("url_path")) for d in saved) == sorted(
        str(d.get("url_path")) for d in listed
    )
