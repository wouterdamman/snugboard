"""Copies of the settings file next to it in .storage/ (contract 2.1, section 5).

Blocking functions without Home Assistant: the store runs them in the executor. The time of a copy
is in its name, so a restored or copied folder does not change its age.
"""

from __future__ import annotations

import json
import os
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Final

from .const import SETTINGS_VERSION
from .layout import (
    Layout,
    OwnMistake,
    Section,
    empty_layout,
    migrate,
    read_layout,
    section_from_copy,
)

KEEP: Final = 3
KEEP_FOR: Final = timedelta(days=30)
_STAMP: Final = "%Y%m%dT%H%M%S%f"


def _copies(path: Path, kind: str) -> list[tuple[datetime, Path]]:
    """The copies of this kind, the newest first. A name that is not ours is left alone."""
    found: list[tuple[datetime, Path]] = []
    prefix = f"{path.name}.{kind}."
    for file in path.parent.glob(f"{prefix}*"):
        try:
            when = datetime.strptime(file.name.removeprefix(prefix), _STAMP).replace(tzinfo=UTC)
        except ValueError:
            continue
        found.append((when, file))
    return sorted(found, reverse=True)


def copy_aside(path: Path, kind: str, now: datetime) -> Path:
    """Copy the file as it is. Raises OSError when that is not possible."""
    target = path.with_name(f"{path.name}.{kind}.{now.astimezone(UTC).strftime(_STAMP)}")
    half = target.with_name(f"{target.name}.tmp")
    try:
        shutil.copyfile(path, half)
        os.replace(half, target)
    finally:
        half.unlink(missing_ok=True)
    return target


def tidy(path: Path, now: datetime) -> None:
    """Remove old backups. They hold layers of people who may be gone."""
    for index, (when, file) in enumerate(_copies(path, "backup")):
        if index >= KEEP or now - when > KEEP_FOR:
            file.unlink(missing_ok=True)


def _damaged(path: Path) -> list[tuple[datetime, Path]]:
    """The damaged files that were kept: our copies, and those that Home Assistant put aside."""
    found = _copies(path, "damaged")
    prefix = f"{path.name}.corrupt."
    for file in path.parent.glob(f"{prefix}*"):
        try:
            when = datetime.fromisoformat(file.name.removeprefix(prefix))
        except ValueError:
            continue
        found.append((when if when.tzinfo else when.replace(tzinfo=UTC), file))
    return found


def tidy_damaged(path: Path, now: datetime, keep_for: timedelta) -> bool:
    """Remove damaged files that are too old. Returns whether there are any left."""
    left = False
    for when, file in _damaged(path):
        if now - when > keep_for:
            file.unlink(missing_ok=True)
        else:
            left = True
    return left


def signature(path: Path) -> tuple[int, int, int] | None:
    """Changes when somebody else writes or replaces the file. None when it is not there."""
    try:
        found = path.stat()
    except OSError:
        return None
    return found.st_ino, found.st_size, found.st_mtime_ns


def backup(path: Path, now: datetime, *, always: bool = False) -> None:
    """Make a backup when there is none of this day yet, or always."""
    copies = _copies(path, "backup")
    if always or not copies or copies[0][0].date() != now.astimezone(UTC).date():
        copy_aside(path, "backup", now)
    tidy(path, now)


def _read(file: Path) -> Layout | None:
    """A copy that is completely good, in the layout of this version. None when it is not good.
    Raises OwnMistake when our own code failed, so nobody knows."""
    try:
        envelope: Any = json.loads(file.read_bytes())
        version = envelope["version"]
        if not 1 <= version <= SETTINGS_VERSION:
            return None
        layout, damaged = read_layout(migrate(version, envelope["data"]), last=True)
    except OwnMistake, MemoryError, ImportError, NameError:
        raise OwnMistake from None
    except Exception:
        # Whatever is wrong with this copy, the next one may be good.
        return None
    return None if damaged else layout


def keep_safety(path: Path, section: Section, now: datetime) -> None:
    """Keep one copy of the safety settings as they are now, next to the daily ones.

    The daily copy is of the first save of a day, so a choice of later that day is not in it. There
    is one of these, and it is only written when it would be different. It has no layer of a person,
    so it does not get too old.
    """
    if "lost" in section or section["revision"] == 0:
        return
    copies = _copies(path, "safety")
    if copies:
        try:
            kept = _read(copies[0][1])
        except OwnMistake:
            kept = None
        if kept is not None and kept["safety"]["settings"] == section["settings"]:
            return
    target = path.with_name(f"{path.name}.safety.{now.astimezone(UTC).strftime(_STAMP)}")
    half = target.with_name(f"{target.name}.tmp")
    data = {**empty_layout(), "safety": section}
    try:
        half.write_text(json.dumps({"version": SETTINGS_VERSION, "data": data}), "utf-8")
        os.replace(half, target)
    finally:
        half.unlink(missing_ok=True)
    for _, file in copies:
        if file != target:
            file.unlink(missing_ok=True)


def newest_backup(path: Path) -> Layout | None:
    """What damaged parts come back from: the newest good daily copy, and the newest copy of the
    safety settings of both kinds, marked as a copy of that moment. A part without a good copy is
    not in it. `unsure` names the layers of which our own code could not read a copy."""
    unsure: set[str] = set()

    def newest(kind: str, *layers: str) -> tuple[datetime, Layout] | None:
        failed = False
        for when, file in _copies(path, kind):
            try:
                layout = _read(file)
            except OwnMistake:
                failed = True
                continue
            if layout is not None:
                return when, layout
        if failed:
            unsure.update(layers)
        return None

    daily = newest("backup", "house", "user", "safety")
    found = [copy for copy in (daily, newest("safety", "safety")) if copy is not None]
    if not found and not unsure:
        return None
    parts: Layout = {"unsure": sorted(unsure)}
    if daily:
        parts.update(daily[1])
    if found:
        when, layout = max(found, key=lambda copy: copy[0])
        parts["safety"] = section_from_copy(layout["safety"], when.timestamp() * 1000)
    return parts


def holds(path: Path, layout: Layout) -> bool:
    """Whether the file has exactly this layout. Home Assistant only logs a write that failed."""
    try:
        return bool(json.loads(path.read_bytes())["data"] == layout)
    except OSError, ValueError, KeyError, TypeError:
        return False


def newest_corrupt(path: Path) -> str:
    """The name of the file that Home Assistant put aside because it was no JSON."""
    names = sorted(file.name for file in path.parent.glob(f"{path.name}.corrupt.*"))
    return names[-1] if names else path.name
