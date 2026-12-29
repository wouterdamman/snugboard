"""Fable review: observations that are printed at the end of the run, also when a test passes."""

from __future__ import annotations

NOTES: list[str] = []


def note(text: str) -> None:
    NOTES.append(text)
