"""The address of the panel file (contract 1.9, section 7).

No Home Assistant import here, so that a test can run it without a container. Everything in this
module blocks (it reads a file): call it in the executor, never on the event loop.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

from .const import MODULE_URL, PANEL_FILE_NAME

# Twelve hex characters are 48 bits: enough to tell two builds apart (not a security check).
VERSION_LENGTH = 12
_READ_SIZE = 1024 * 1024


class PanelFileError(Exception):
    """The panel file is not there or cannot be read. The text is for the person who installs."""


def panel_version(frontend_dir: Path) -> str:
    """The first 12 hex characters of the SHA-256 of the panel file."""
    name = f"frontend/{PANEL_FILE_NAME}"
    digest = hashlib.sha256()
    size = 0
    try:
        with (frontend_dir / PANEL_FILE_NAME).open("rb") as handle:
            while chunk := handle.read(_READ_SIZE):
                digest.update(chunk)
                size += len(chunk)
    except FileNotFoundError:
        raise PanelFileError(
            f"Snugboard cannot start: {name} is missing from the integration folder. "
            "Install Snugboard again from the package of a release."
        ) from None
    except OSError as err:
        raise PanelFileError(
            f"Snugboard cannot start: {name} cannot be read ({err.strerror or 'unknown error'}). "
            "Check the permissions of the integration folder, or install Snugboard again."
        ) from None
    if size == 0:
        raise PanelFileError(
            f"Snugboard cannot start: {name} is empty. "
            "Install Snugboard again from the package of a release."
        )
    return digest.hexdigest()[:VERSION_LENGTH]


def panel_module_url(frontend_dir: Path) -> str:
    """The address that Home Assistant loads the panel from, with the version of the file.

    The version changes when the file changes, so a browser that kept the old panel (the address is
    served with a long cache time by Home Assistant) fetches the new one after an upgrade.
    """
    return f"{MODULE_URL}?v={panel_version(frontend_dir)}"
