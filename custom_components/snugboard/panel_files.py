"""The files of the panel, and the address they have (contract 1.9, section 7).

Read once, when the integration starts, and served from memory. So the address and the contents
always belong together, also while an update has replaced the files on disk and Home Assistant was
not restarted yet. That is why a browser may keep them for a month.

No Home Assistant import here, so that a test can run it without a container. Everything in this
module blocks (it reads files): call it in the executor, never on the event loop.
"""

from __future__ import annotations

import gzip
import hashlib
from collections.abc import Iterable
from dataclasses import dataclass, field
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
# A font is compressed already.
PACKED_SUFFIXES = (".js", ".txt")


class PanelFileError(Exception):
    """The panel files are not there or cannot be read. The text is for the person who installs."""


@dataclass(frozen=True, slots=True)
class PanelFiles:
    """Every file of the frontend folder, and one hash over all of them."""

    version: str
    files: dict[str, bytes]
    # The text files that gzip makes smaller, compressed from the same bytes (decision 0054).
    packed: dict[str, bytes] = field(default_factory=dict)

    def address(self, name: str) -> str:
        """The address of a file. Everything that changes a file changes this."""
        return f"{STATIC_URL_PATH}/{self.version}/{name}"

    def find(self, version: str, name: str) -> tuple[bytes, str] | None:
        """The contents and the content type, only for the version that is running."""
        if version != self.version or name not in self.files:
            return None
        return self.files[name], CONTENT_TYPES[Path(name).suffix]


def accepts_gzip(headers: Iterable[str]) -> bool:
    """What `Accept-Encoding` says (RFC 9110, 12.5.3). Whatever is not clear is a no.

    Not the check of aiohttp itself: that one looks for the word, and reads `gzip;q=0` as a yes.
    """
    weights: dict[str, float] = {}
    for part in ",".join(headers).split(","):
        name, *parameters = (piece.strip().lower() for piece in part.split(";"))
        weight = 1.0
        for parameter in parameters:
            key, _, value = parameter.partition("=")
            if key.strip() == "q":
                try:
                    weight = float(value)
                except ValueError:
                    weight = 0.0
        # The name twice, or a weight that does not exist: the lowest counts, and NaN is a no.
        weight = weight if 0 < weight <= 1 else 0.0
        weights[name] = min(weight, weights.get(name, 1.0))
    return weights.get("gzip", weights.get("x-gzip", weights.get("*", 0.0))) > 0


def read_panel_files(frontend_dir: Path) -> PanelFiles:
    """Read the folder. A file that is missing, empty or unreadable is a clear error."""
    for name in (PANEL_FILE_NAME, START_FILE_NAME):
        if not (frontend_dir / name).exists():
            raise PanelFileError(
                f"Snugboard cannot start: frontend/{name} is missing from the integration folder. "
                "Install Snugboard again from the package of a release."
            )
    files: dict[str, bytes] = {}
    packed: dict[str, bytes] = {}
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
        if path.suffix in PACKED_SUFFIXES:
            # Without a time in it, so that the same file gives the same bytes here.
            smaller = gzip.compress(data, 9, mtime=0)
            if len(smaller) < len(data):
                packed[path.name] = smaller
        # With the length, so that no two folders can look the same. Over the plain bytes: gzip can
        # give others on another computer.
        digest.update(f"{path.name}\n{len(data)}\n".encode())
        digest.update(data)
    return PanelFiles(digest.hexdigest()[:VERSION_LENGTH], files, packed)
