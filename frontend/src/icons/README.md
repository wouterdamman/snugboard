# Icons

Google's Material Symbols (Apache-2.0, decision 0007). Only the paths we use are copied, from one pinned
commit of `google/material-design-icons`, as plain strings in `paths.ts`, and the few
of the first screen in `first-paths.ts`, of the edit mode in `edit-paths.ts` of the modules on Home in
`home-paths.ts` and of the controls in `control-paths.ts`. `SOURCES.json` records for every icon
the upstream file and the SHA-256 of its path; `LICENSE-material-symbols.txt` is the license text.
A unit test checks that the three agree. A gap is filled with our own drawing, recorded as project code.

`icon(name)` draws an icon; a name outside our list draws the fallback. Icons are decoration: locks, doors and
alarms always have text next to them. Code in the first load uses `firstIcon(name)` from `first.ts`.
