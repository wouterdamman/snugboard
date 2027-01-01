"""Makes the two fonts that ship with Snugboard (decision 0043) out of their official files.

A person runs this once per new version of a font, never the build and never CI:

    uv run --no-project --with "fonttools[woff]==4.69.1" python -I scripts/make_fonts.py <folder>

The folder holds `legible.ttf` and `round.ttf`, fetched by hand from the addresses in SOURCES. A file
with another checksum is refused. The same input gives the same bytes. What it does: the weights 300
to 600 that the design uses, the letters of the European languages in Latin script, and figures that
all have the same width. The names in the font stay: neither font has a reserved name.
"""

from __future__ import annotations

import hashlib
import sys
from io import BytesIO
from pathlib import Path
from typing import Any, Final

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SOURCES: Final = {
    # Atkinson Hyperlegible Next 2.001, of the Braille Institute.
    # googlefonts/atkinson-hyperlegible-next, fonts/variable/AtkinsonHyperlegibleNext[wght].ttf
    # at commit 7925f50f649b3813257faf2f4c0b381011f434f1
    "legible": "5a455d1cfa099b601ab70751bb9673e8fe1854dc4500c80e1a220d0d75e31745",
    # Nunito 3.602. googlefonts/nunito, fonts/variable/Nunito[wght].ttf
    # at commit 8c6a9bb9732545b9ed53f29ec5e1ab0ff53c4e6f
    "round": "bb55a5ca5c2042335b3991af27c4d0705d0ef41cac6164ac737fd8f2a1e85207",
}
WEIGHTS: Final = (300, 600)
LETTERS: Final = [
    *range(0x20, 0x7F),
    *range(0xA0, 0x180),  # Latin-1 and Latin Extended-A
    *range(0x218, 0x21C),  # Romanian
    0x1E9E,  # the capital of the German sharp s
    *range(0x2010, 0x2016),
    *range(0x2018, 0x201F),
    *(0x2022, 0x2026, 0x2030, 0x2039, 0x203A, 0x20AC, 0x2122, 0x2212, 0x2248, 0x2264, 0x2265),
]
FEATURES: Final = ["kern", "mark", "mkmk", "ccmp", "locl", "calt", "liga"]
# The buttons where a font is chosen: "Aa" and the name, in English and Dutch. A tiny file per font, so
# that nobody downloads a font to look at it.
NAMES: Final = {
    "legible": sorted({ord(letter) for letter in "Aa Easy to read Goed leesbaar"}),
    "round": sorted({ord(letter) for letter in "Aa Round Rond"}),
}
OUT: Final = Path(__file__).resolve().parent.parent / "frontend" / "fonts"


def same_width(font: Any) -> None:
    """Gives the figures the shapes that all have one width, when the font has them apart."""
    table = font["GSUB"].table
    swaps: dict[str, str] = {}
    for record in table.FeatureList.FeatureRecord:
        if record.FeatureTag == "tnum":
            for index in record.Feature.LookupListIndex:
                for part in table.LookupList.Lookup[index].SubTable:
                    swaps.update(getattr(part, "ExtSubTable", part).mapping)
    for cmap in font["cmap"].tables:
        for code in range(0x30, 0x3A):
            if code in cmap.cmap:
                cmap.cmap[code] = swaps.get(cmap.cmap[code], cmap.cmap[code])
    widths = {font["hmtx"][font.getBestCmap()[code]][0] for code in range(0x30, 0x3A)}
    if len(widths) != 1:
        raise SystemExit(f"the figures have more than one width: {sorted(widths)}")


def make(name: str, folder: Path) -> None:
    write(name, name, LETTERS, folder)
    write(name, f"{name}-name", NAMES[name], folder)


def write(name: str, to: str, letters: list[int], folder: Path) -> None:
    source = folder / f"{name}.ttf"
    if hashlib.sha256(source.read_bytes()).hexdigest() != SOURCES[name]:
        raise SystemExit(f"{source} is not the file that we looked at")
    font = TTFont(source, recalcTimestamp=False)
    same_width(font)
    font = instancer.instantiateVariableFont(font, {"wght": WEIGHTS})
    # Written and read again: the cutter needs an entry for every glyph.
    whole = BytesIO()
    font.save(whole)
    font = TTFont(whole, recalcTimestamp=False)
    options = subset.Options()
    options.layout_features = FEATURES
    options.hinting = False
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.notdef_outline = True
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=letters)
    cutter.subset(font)
    font.flavor = "woff2"
    out = OUT / f"{to}.woff2"
    font.save(out)
    print(f"{out.name}: {out.stat().st_size} bytes, {hashlib.sha256(out.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    for each in SOURCES:
        make(each, Path(sys.argv[1]))
