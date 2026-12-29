# Layouts

Contract: `docs/contracts/1.8-layouts.md`.

- `screen.ts`: the screen type from a width, the four-word choice read as hostile input, and the band around a border.
- `screen-controller.ts`: follows the width of its host element and the choice of this device.
- `device-store.ts`: the one use of browser storage, the key `snugboard.screen`. The lint (`scripts/html-sinks-lib.mjs`) refuses browser storage in every other file.
- `frame.ts`: `<snugboard-frame>`, regions `header`, `nav` and the page.
- `grid.ts`: `<snugboard-grid>`, tiles in equal columns.
