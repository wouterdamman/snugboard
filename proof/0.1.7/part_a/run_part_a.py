"""Run the Part A pytest suite with Home Assistant imported before pytest loads plugins.

Why: pytest-homeassistant-custom-component's plugins.py imports respx (line 47), which
imports httpx, before any homeassistant module. Home Assistant 2026.11.0 calls
httpx2.alias_httpx() in its package __init__, and that must run before the first
`import httpx`. Importing homeassistant here first keeps that order.

Usage (from the repository root, inside the throwaway venv):
    python proof/0.1.7/part_a/run_part_a.py [extra pytest args]
"""

import sys
from pathlib import Path

import homeassistant  # noqa: F401  must run before any plugin imports httpx
import pytest

HERE = Path(__file__).resolve().parent
sys.exit(pytest.main(["-p", "no:cacheprovider", "-s", "-q", str(HERE), *sys.argv[1:]]))
