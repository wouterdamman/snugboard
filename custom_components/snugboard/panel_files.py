"""The files of the panel, and the address they have (contract 1.9, section 7).

Read once, when the integration starts, and served from memory. So the address and the contents
always belong together, also while an update has replaced the files on disk and Home Assistant was
not restarted yet. That is why a browser may keep them for a month.

No Home Assistant import here, so that a test can run it without a container. Everything in this
module blocks (it reads files): call it in the executor, never on the event loop.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

from .const import PANEL_FILE_NAME, START_FILE_NAME, STATIC_URL_PATH

# Twelve hex characters are 48 bits: enough to tell two builds apart (not a security check).
VERSION_LENGTH = 12
# What the build can make. A file of another kind is not served.
CONTENT_TYPES = {
    ".js": "text/javascript",
    ".txt": "text/plain",
    ".woff2": "font/woff2",
}


class PanelFileError(Exception):
    """The panel files are not there or cannot be read. The text is for the person who installs."""


@dataclass(frozen=True, slots=True)
class PanelFiles:
    """Every file of the frontend folder, and one hash over all of them."""

    version: str
    files: dict[str, bytes]

    def address(self, name: str) -> str:
        """The address of a file. Everything that changes a file changes this."""
        return f"{STATIC_URL_PATH}/{self.version}/{name}"

    def find(self, version: str, name: str) -> tuple[bytes, str] | None:
        """The contents and the content type, only for the version that is running."""
        if version != self.version or name not in self.files:
            return None
        return self.files[name], CONTENT_TYPES[Path(name).suffix]


def read_panel_files(frontend_dir: Path) -> PanelFiles:
    """Read the folder. A file that is missing, empty or unreadable is a clear error."""
    for name in (PANEL_FILE_NAME, START_FILE_NAME):
        if not (frontend_dir / name).exists():
            raise PanelFileError(
                f"Snugboard cannot start: frontend/{name} is missing from the integration folder. "
                "Install Snugboard again from the package of a release."
            )
    files: dict[str, bytes] = {}
    digest = hashlib.sha256()
    for path in sorted(frontend_dir.iterdir()):
        if path.suffix not in CONTENT_TYPES:
            continue
        try:
            data = path.read_bytes()
        except OSError as err:
            raise PanelFileError(
                f"Snugboard cannot start: frontend/{path.name} cannot be read "
                f"({err.strerror or 'unknown error'}). Check the permissions of the integration "
                "folder, or install Snugboard again."
            ) from None
        if not data:
            raise PanelFileError(
                f"Snugboard cannot start: frontend/{path.name} is empty. "
                "Install Snugboard again from the package of a release."
            )
        files[path.name] = data
        # With the length, so that no two folders can look the same.
        digest.update(f"{path.name}\n{len(data)}\n".encode())
        digest.update(data)
    return PanelFiles(digest.hexdigest()[:VERSION_LENGTH], files)
