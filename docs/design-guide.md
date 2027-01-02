# Design guide

This guide is the source of truth for the look of Snugboard. The tables in it are generated from `frontend/src/design/` and the icon list in `frontend/src/icons/`. CI fails when the generated parts are out of date. To update them, run:

```sh
node frontend/src/design/generate.ts
```

## Themes

Four themes: Black (default), Grey, White and Pastel. A theme is applied with `data-theme` on the panel root. Only the panel root includes `themeStyles`; cards inherit the theme and never set it.

## Rules

- Names say what a colour is for, never what it looks like.
- Accent only for what is on or running. A person can choose another accent. What needs a look is orange and an alarm is red, whatever the accent ([0037](decisions/0037-a-colour-of-your-own.md)).
- Alarm, signals and warnings always come with a word, never colour alone.
- A state differs by more than colour: shape, text, icon or border style.
- Focus is one shared plain `:focus` ring. Only `:focus:not(:focus-visible)` removes it.
- Motion only inside `@media (prefers-reduced-motion: no-preference)`.
- No flex `gap`, `inset` or `aspect-ratio` without a fallback.
- The font is the one of the device. A person can choose "Easy to read" or "Round", which come with the integration ([0043](decisions/0043-a-choice-of-font-and-a-way-back.md)). Never a font from outside, and never one that somebody did not choose.
- Icons are Google's Material Symbols (Apache-2.0), and only the paths in `frontend/src/icons` are used.
- Text-muted, alarm and the signal colours are never drawn on `surface-control`.
- A colour pair may be used only if it has a rule in `CONTRAST_RULES`.

## Colours

<!-- generated:colors -->

| Token | Black | Grey | White | Pastel |
|---|---|---|---|---|
| `surface-page` | `#000000` | `#2c2c2e` | `#f2f2f7` | `#f6efe7` |
| `surface-card` | `#0f0f0f` | `#3a3a3d` | `#ffffff` | `#fffaf4` |
| `surface-control` | `#1a1a1a` | `#4a4a4e` | `#e9e9ee` | `#f0e6da` |
| `surface-selected` | `#262626` | `#56565b` | `#d1d1d6` | `#e3d5c4` |
| `surface-sheet` | `#0a0a0a` | `#323235` | `#f2f2f7` | `#f6efe7` |
| `line` | `#1c1c1c` | `#48484c` | `#e5e5ea` | `#eee4da` |
| `track` | `#262626` | `#505055` | `#e5e5ea` | `#ece1d4` |
| `state-off` | `#3a3a3a` | `#6c6c70` | `#c7c7cc` | `#d2c6b6` |
| `text-primary` | `#f5f5f5` | `#f5f5f5` | `#111111` | `#2f2a36` |
| `text-soft` | `#bdbdbd` | `#d1d1d6` | `#3a3a3c` | `#4a4452` |
| `text-secondary` | `#8f8f8f` | `#bababd` | `#68686d` | `#686073` |
| `text-muted` | `#7c7c7c` | `#a4a4a8` | `#6d6d73` | `#72697c` |
| `accent` | `#ff8a1f` | `#ff8a1f` | `#bc5908` | `#b84f86` |
| `accent-soft` | `rgba(255, 138, 31, 0.14)` | `rgba(255, 138, 31, 0.16)` | `rgba(188, 89, 8, 0.12)` | `rgba(184, 79, 134, 0.14)` |
| `accent-text` | `#ff8a1f` | `#ffa756` | `#a14c06` | `#97416e` |
| `on-accent` | `#000000` | `#000000` | `#ffffff` | `#ffffff` |
| `attention` | `#ff8a1f` | `#ff8a1f` | `#b34700` | `#b34700` |
| `alarm` | `#ff4d4d` | `#ff7d7d` | `#d70015` | `#c62828` |
| `signal-ok` | `#30d158` | `#30d158` | `#1a7f37` | `#1a7d36` |
| `signal-caution` | `#ffd60a` | `#ffd60a` | `#8a6500` | `#8a6500` |
| `signal-warning` | `#ff8a1f` | `#ff8a1f` | `#b34700` | `#b34700` |
| `signal-severe` | `#ff4d4d` | `#ff7d7d` | `#c4001a` | `#c4001a` |
| `focus` | `#f5f5f5` | `#f5f5f5` | `#111111` | `#2f2a36` |
| `scrim` | `rgba(0, 0, 0, 0.6)` | `rgba(0, 0, 0, 0.5)` | `rgba(0, 0, 0, 0.25)` | `rgba(47, 42, 54, 0.25)` |
| `halo` | `rgba(245, 245, 245, 0.12)` | `rgba(245, 245, 245, 0.16)` | `rgba(17, 17, 17, 0.1)` | `rgba(47, 42, 54, 0.1)` |

<!-- /generated:colors -->

## Contrast

Text needs 4.5; large text and graphic objects need 3.0. Every pair must also pass with a margin of 0.05 (a scanner read 4.49 for a pair that we computed as 4.51), so the table shows the required minimum, for example 4.55. A ratio below its minimum would be written in bold and would turn the check red. No ratio is bold today: every pair passes.

<!-- generated:contrast -->

| Text or graphic | On | Black | Grey | White | Pastel | Minimum |
|---|---|---|---|---|---|---|
| `text-primary` | `surface-page` | 19.2 | 12.7 | 16.9 | 12.2 | 4.5 |
| `text-primary` | `surface-card` | 17.5 | 10.3 | 18.8 | 13.4 | 4.5 |
| `text-primary` | `surface-control` | 15.9 | 8.0 | 15.6 | 11.3 | 4.5 |
| `text-primary` | `surface-sheet` | 18.1 | 11.7 | 16.9 | 12.2 | 4.5 |
| `text-soft` | `surface-page` | 11.1 | 9.1 | 10.1 | 8.2 | 4.5 |
| `text-soft` | `surface-card` | 10.2 | 7.4 | 11.3 | 9.0 | 4.5 |
| `text-soft` | `surface-control` | 9.2 | 5.7 | 9.3 | 7.6 | 4.5 |
| `text-soft` | `surface-sheet` | 10.5 | 8.3 | 10.1 | 8.2 | 4.5 |
| `text-secondary` | `surface-page` | 6.4 | 7.1 | 4.9 | 5.2 | 4.5 |
| `text-secondary` | `surface-card` | 5.9 | 5.8 | 5.5 | 5.7 | 4.5 |
| `text-secondary` | `surface-control` | 5.3 | 4.5 | 4.5 | 4.8 | 4.5 |
| `text-secondary` | `surface-sheet` | 6.1 | 6.6 | 4.9 | 5.2 | 4.5 |
| `accent-text` | `surface-page` | 8.9 | 7.2 | 5.2 | 5.5 | 4.5 |
| `accent-text` | `surface-card` | 8.1 | 5.8 | 5.9 | 6.1 | 4.5 |
| `accent-text` | `surface-control` | 7.3 | 4.5 | 4.8 | 5.1 | 4.5 |
| `accent-text` | `surface-sheet` | 8.3 | 6.6 | 5.2 | 5.5 | 4.5 |
| `text-muted` | `surface-page` | 5.0 | 5.6 | 4.6 | 4.5 | 4.5 |
| `text-muted` | `surface-card` | 4.5 | 4.5 | 5.1 | 5.0 | 4.5 |
| `text-muted` | `surface-sheet` | 4.7 | 5.1 | 4.6 | 4.5 | 4.5 |
| `attention` | `surface-page` | 8.9 | 5.9 | 4.9 | 4.8 | 4.5 |
| `attention` | `surface-card` | 8.1 | 4.8 | 5.5 | 5.2 | 4.5 |
| `attention` | `surface-sheet` | 8.3 | 5.4 | 4.9 | 4.8 | 4.5 |
| `alarm` | `surface-page` | 6.4 | 5.6 | 4.8 | 4.9 | 4.5 |
| `alarm` | `surface-card` | 5.8 | 4.5 | 5.3 | 5.4 | 4.5 |
| `alarm` | `surface-sheet` | 6.0 | 5.1 | 4.8 | 4.9 | 4.5 |
| `signal-ok` | `surface-page` | 10.3 | 6.8 | 4.5 | 4.5 | 4.5 |
| `signal-ok` | `surface-card` | 9.4 | 5.6 | 5.0 | 5.0 | 4.5 |
| `signal-ok` | `surface-sheet` | 9.7 | 6.3 | 4.5 | 4.5 | 4.5 |
| `signal-caution` | `surface-page` | 14.8 | 9.8 | 4.7 | 4.6 | 4.5 |
| `signal-caution` | `surface-card` | 13.5 | 8.0 | 5.3 | 5.1 | 4.5 |
| `signal-caution` | `surface-sheet` | 14.0 | 9.0 | 4.7 | 4.6 | 4.5 |
| `signal-warning` | `surface-page` | 8.9 | 5.9 | 4.9 | 4.8 | 4.5 |
| `signal-warning` | `surface-card` | 8.1 | 4.8 | 5.5 | 5.2 | 4.5 |
| `signal-warning` | `surface-sheet` | 8.3 | 5.4 | 4.9 | 4.8 | 4.5 |
| `signal-severe` | `surface-page` | 6.4 | 5.6 | 5.5 | 5.4 | 4.5 |
| `signal-severe` | `surface-card` | 5.8 | 4.5 | 6.2 | 6.0 | 4.5 |
| `signal-severe` | `surface-sheet` | 6.0 | 5.1 | 5.5 | 5.4 | 4.5 |
| `text-primary` | `surface-selected` | 13.8 | 6.6 | 12.4 | 9.6 | 4.5 |
| `text-soft` | `surface-selected` | 8.0 | 4.7 | 7.4 | 6.5 | 4.5 |
| `accent-text` | `accent-soft` over `surface-card` | 6.6 | 4.5 | 5.0 | 5.1 | 4.5 |
| `accent-text` | `accent-soft` over `surface-page` | 7.6 | 5.5 | 4.5 | 4.7 | 4.5 |
| `accent-text` | `accent-soft` over `surface-sheet` | 6.9 | 5.0 | 4.5 | 4.7 | 4.5 |
| `text-primary` | `accent-soft` over `surface-card` | 14.3 | 8.0 | 16.1 | 11.2 | 4.5 |
| `on-accent` | `accent` | 8.9 | 8.9 | 4.5 | 4.6 | 4.5 |
| `accent` | `surface-page` | 8.9 | 5.9 | 4.1 | 4.0 | 3.0 |
| `accent` | `surface-card` | 8.1 | 4.8 | 4.5 | 4.4 | 3.0 |
| `accent` | `surface-control` | 7.3 | 3.7 | 3.7 | 3.7 | 3.0 |
| `accent` | `surface-sheet` | 8.3 | 5.4 | 4.1 | 4.0 | 3.0 |
| `focus` | `surface-page` | 19.2 | 12.7 | 16.9 | 12.2 | 3.0 |
| `focus` | `surface-card` | 17.5 | 10.3 | 18.8 | 13.4 | 3.0 |
| `focus` | `surface-control` | 15.9 | 8.0 | 15.6 | 11.3 | 3.0 |
| `focus` | `surface-sheet` | 18.1 | 11.7 | 16.9 | 12.2 | 3.0 |
| `focus` | `surface-selected` | 13.8 | 6.6 | 12.4 | 9.6 | 3.0 |

<!-- /generated:contrast -->

## States of a tile

Every state differs from every other by more than colour: an icon, a word, the shape of the border, a ring, or placeholder bars. A unit test compares these cues pairwise, and a browser test compares the rendered tiles. Focus is the shared plain `:focus` ring of `styles.ts`. Alarm, attention and unavailable always show a word and an icon. A tap on the tile opens the room page; a lamp button on the tile switches only lights. The tile shows locks, covers and alarm panels but never operates them.

<!-- generated:states -->

| State | Icon | Word | Border | Ring | Placeholder bars |
|---|---|---|---|---|---|
| `on` | `light-on` | `on` | solid | none | no |
| `off` | `light` | `off` | solid | none | no |
| `attention` | `attention` | `attention` | solid | none | no |
| `alarm` | `alarm` | `alarm` | solid | inner | no |
| `unavailable` | `unavailable` | `unavailable` | dashed | none | no |
| `loading` | `loading` | `loading` | solid | none | yes |
| `empty` | `home` | `empty` | dotted | none | no |
| `focus` | none | none | solid | outline | no |

<!-- /generated:states -->

## Shared parts of a card

Built in sub-phase 1.3 under `frontend/src/cards/base/`; every card uses them and none draws its own.

- **Words** live in `frontend/src/i18n/en.ts` and `nl.ts`, typed by `messages.ts`: a missing key does not compile. A page fetches the words of one language; only the words of the first screen are in the first load ([0035](decisions/0035-words-of-one-language.md)). `cards/strings.ts` is only a thin adapter over the tile part. The placeholder rows below that name `cards/strings.ts` now mean the same words in `i18n/en.ts` and `i18n/nl.ts`.
- **Notices** (`notice.ts`): loading, no connection, old data, silent and empty each have their own icon and word, never a colour alone. When several apply, the first of loading, offline, old data, silent, empty wins. The room tile keeps its own look for offline and old data until sub-phase 1.4 moves it onto the notice, so nothing on the tile changed.
- **Names** (`text.ts`): a name from Home Assistant is shown as text in its own element with `dir="auto"` and `unicode-bidi: isolate`, so it can neither reorder the words around it nor pose as one of our words. The state is always its own element.
- **The deliberate dialog** (`deliberate-dialog.ts`): one dialog for the whole panel. It says the kind and the action in our words and shows the cleaned name. Its text says that the extra step prevents a wrong tap and never claims security. The confirm control is dead for 800 ms, cannot be passed with a double tap, a held key or a script, and the buttons swap when the first tap would land on the confirm control. Focus starts on Cancel, stays inside, and returns to the card. A lock or alarm panel that asks for a code adds a masked field with the label "Code" between the name and the buttons; focus still starts on Cancel, the field may stay empty, and it is emptied whenever the dialog closes.
- **Hold** (`tap-hold.ts`): a long press is only a second way to something that has a visible control. It never calls a service by itself.
- **Pictures** (`url.ts`): a picture address from data is shown only through `localUrl`, which allows four exact prefixes on our own origin. A lint rule refuses any other way for data to reach `src`, and `href` and `style` always.
### Shared look of an item card

Built in sub-phase 1.4 (`cards/base/item-card.ts`, `card-styles.ts`, `controls.ts`, `slider.ts`); the 17 cards of 1.4 to 1.7 are the same family as the room tile.

- **Surface**: `surface-card`, radius `card`, no shadow. An on card gets the accent border; a silent one a dashed border; old data or no connection makes the tone quiet, not red, except for a safety state that warns: that keeps its tone.
- **Head**: a pill with the state icon and the state word at the top left, the history button (44 by 44 px) at the top right, then the name, then the detail: a number is light and large, words have the size of a row title. A hold on the head opens the history, as does the button.
- **Meta line**: the notice (old data, no connection) and an age line by the rule of `cards/base/age.ts`: "Last changed ... ago" always for a door, window, garage door, gate, motion and a lock; only after a day for an alarm panel, a detector, a temperature and a humidity; never for the rest (the history pop-up gives it). A device that does not report says "No report for at least 3 hours" instead. For a calm safety state on old data also "Last known: Locked" with its age, while the pill says "Not known". Never a time that Home Assistant did not report.
- **Controls**: buttons, a row of buttons, a segmented choice and the slider come from `controls.ts` and `slider.ts`, at least 44 by 44 px. A row of buttons and a choice are segments as wide as their words: they fill the row, wrap when it is full, put two or more on a row where they fit, and never break a word unless it is wider than the card. Icon buttons (previous, play, next) share one row. Two buttons that must not touch, like mute and turn off, sit at the two ends of a row. A toggle has one name and `aria-pressed`, and its icon changes too. A native select is not used: it hides the options, and a long name is cut ("Heat or cool" read as "Heat", which is another mode). One exception, [0048](decisions/0048-the-form-of-the-controls.md): the line of a helper or device with a list, which can have 200 options. It goes under the name when it does not fit, and shows what Home Assistant reports again after a refusal. A pressed or wanted state has a word or a shape, not colour alone. A silent card has no controls; with old data they are present but `aria-disabled`.
- **Wide form**: a card with many controls (thermostat, media player) puts the head at the left and the controls at the right when it is at least 22 em of the body text wide (330 px with the 15 px body token; `cards/base/wide.ts`, one controller and one threshold). At 200 % text the threshold doubles and the card is in its narrow form, one column, nothing beside anything else. The narrow form has the same segments and the same stepper (minus, value, plus on one row).
- **Feedback**: a control shows "Sending" while busy and keeps the card state until Home Assistant reports; one polite status line (`role="status"`) says a failure, no answer, a changed device or a refusal for 20 seconds.
- **Words**: all card words are under the key `cards` in `i18n/en-cards.ts` and `i18n/nl-cards.ts`, grouped per card, and no word claims safe or secure.

## Scales

<!-- generated:scales -->

**Space**

| Name | Value | Variable |
|---|---|---|
| `1` | 4px | `--sb-space-1` |
| `2` | 8px | `--sb-space-2` |
| `3` | 12px | `--sb-space-3` |
| `4` | 16px | `--sb-space-4` |
| `5` | 20px | `--sb-space-5` |
| `6` | 24px | `--sb-space-6` |
| `7` | 32px | `--sb-space-7` |

**Radius**

| Name | Value | Variable |
|---|---|---|
| `card` | 20px | `--sb-radius-card` |
| `control` | 14px | `--sb-radius-control` |
| `inner` | 10px | `--sb-radius-inner` |
| `round` | 50% | `--sb-radius-round` |

**Height**

| Name | Value | Variable |
|---|---|---|
| `control` | 52px | `--sb-height-control` |
| `segment` | 44px | `--sb-height-segment` |
| `row` | 48px | `--sb-height-row` |
| `row-large` | 64px | `--sb-height-row-large` |
| `tap-min` | 44px | `--sb-height-tap-min` |
| `tile-phone` | 88px | `--sb-height-tile-phone` |
| `tile-tablet` | 118px | `--sb-height-tile-tablet` |
| `tile-wide` | 52px | `--sb-height-tile-wide` |

**Font sizes**

| Name | Value | Variable |
|---|---|---|
| `label` | 12px | `--sb-font-size-label` |
| `meta` | 13px | `--sb-font-size-meta` |
| `body` | 15px | `--sb-font-size-body` |
| `row-title` | 16px | `--sb-font-size-row-title` |
| `number-small` | 24px | `--sb-font-size-number-small` |
| `page-title` | 32px | `--sb-font-size-page-title` |
| `number-hero` | 48px | `--sb-font-size-number-hero` |

**Font weights**

| Name | Value | Variable |
|---|---|---|
| `light` | 300 | `--sb-font-weight-light` |
| `regular` | 400 | `--sb-font-weight-regular` |
| `strong` | 600 | `--sb-font-weight-strong` |

**Tracking**

| Name | Value | Variable |
|---|---|---|
| `number` | -0.02em | `--sb-tracking-number` |
| `label` | 0.04em | `--sb-tracking-label` |

**Line**

| Name | Value | Variable |
|---|---|---|
| `hairline` | 1px | `--sb-line-hairline` |
| `strong` | 2px | `--sb-line-strong` |
| `ring-width` | 2px | `--sb-line-ring-width` |
| `ring-offset` | 2px | `--sb-line-ring-offset` |

**Icon size**

| Name | Value | Variable |
|---|---|---|
| `small` | 16px | `--sb-icon-size-small` |
| `medium` | 20px | `--sb-icon-size-medium` |
| `large` | 24px | `--sb-icon-size-large` |

**Breakpoints**

| Name | Value |
|---|---|
| `tablet` | 600px |
| `desktop` | 1024px |

<!-- /generated:scales -->

## Layouts

The screen type, the page frame and the grid (contract 1.8, `frontend/src/layout/`). The sizes come from the breakpoint tokens.

- The screen type is `phone` below 600 px, `tablet` below 1024 px and `desktop` from there, measured on the width of the panel element, not of the window. A width that jumps around a border (a scroll bar that comes and goes) cannot flip the layout: the type changes only when the width is 32 px beyond the border.
- A person can override the type for one device: `auto`, `phone`, `tablet` or `desktop`. Snugboard keeps the choice in the browser, in `localStorage` under the key `snugboard.screen`, written by `layout/device-store.ts` only. Two other things are there: the last look of the person who used the device, under `snugboard.look` ([0039](decisions/0039-the-last-look-on-the-device.md)), and which lists of Home somebody folded, under `snugboard.folds`, written by `modules/kept-folds.ts` only ([contract 3.2](contracts/3.2-modules.md), section 7). The lint refuses browser storage anywhere else, another key, and a key that is built at run time.
- The type sets the arrangement (the form of the navigation, the compact tile). The real width sets the number of columns. A type that does not suit the width never causes sideways scrolling.
- `<snugboard-frame>`: regions `header`, `nav` and the page. One `main` landmark. A region without content takes no room and gives no landmark. The order of the elements is the order on the screen, so the order of focus is too.
- The navigation is at the bottom of every screen ([0025](decisions/0025-the-new-look.md)). On a phone each item has its icon above its word; on a wider screen they stand side by side in the middle of a bar of 84 px. It floats over the page while it scrolls. A control that gets the focus under it is scrolled into view (WCAG 2.4.11), also when the focus moves inside one page or card.
- `<snugboard-grid>`: equal columns of at least 177 px (1.5 times the tablet tile height, over the 150 px of the contract), so one column at 320 px. Tiles in one row are equally high.
- **The sides** of a page are 20 px on a phone, 16 px below 360 px, and 32 px on a wider screen. Small cards stand 8 px apart. A small heading has 24 px above it and 8 px below.
- **Rooms on a phone** ([0049](decisions/0049-the-new-form-of-home.md)): two beside each other, 8 px apart, from 150 px in the size of the text. One per row on a phone of 320 px, with large text, or when a room has a word of 15 letters or more, which does not fit in half the width. Each floor starts on a row of its own, and a last room alone keeps its width. The state, the humidity and the lamp go to a line of their own when they do not fit; nothing is cut.
- **The one exception to equal columns**: a tile with many controls takes two columns. Which kinds do is decided in one place, `spanOf` in `cards/card-for.ts`: the thermostat and the media player, nothing else. The owner of the grid puts `data-span="2"` on the child of those kinds. The grid measures its own columns (before the first paint and on every width change) and spans only when it has two or more, so a one-column grid, never gets a second column or scrolls sideways. There is no dense packing: a hole in the grid is accepted, because the order on the screen is the order of focus.
- **Floors on the home** share a row when they fit. A floor is as many columns wide as it has rooms, on the same columns as every tile, so all tiles are equally wide. Columns that no row uses are left out, so the tiles fill the width. The order stays the order of Home Assistant. With more than one column a hairline under the heading shows which rooms belong to it; a long name grows upwards.
- Safe areas of a phone with a notch: `env(safe-area-inset-*)`, each with a plain line before it for browsers without it.

## Pages

Contract 1.9, `frontend/src/app/` and `frontend/src/pages/`. The panel and the demo share one shell, so the demo shows what the panel shows.

- **Every page** has one `h1` in the page title size, light. Only the greeting of Home is strong. It gets the focus when a person opens the page. Below it stands the notice about old data or no connection, once for the whole page.
- **Sections** have a small `h2` label like the floors on the home: secondary text, capitals. A room with one section has no heading.
- **Cards and rows** (`pages/cells.ts`). What a person operates is a card. What only tells something or only switches is a row of at least 48 px, and the rows of a section share one card with hairlines between them. A row has the name at the left and the value at the right; when they do not fit, the value goes under the name and no word is broken. What needs attention keeps its order, the worst first.
- **Two columns** on the room page and the Security page when two of 22 em of body text fit, else one, in the same order. So double text gives one column again.
- **The form of the room tile** ([0046](decisions/0046-the-setup-is-one-card.md)). The top line has the temperature at the left and the pill at the right. The bottom row has the name at the left, then the small signs (media, in use, and the lamp when a warning has the place of the pill), then the humidity. On a narrow tile the humidity has a line of its own under the name, which every tile keeps when a room of the house has a humidity. At least 8 px stand between a sign and the name or the temperature, and the names of one row stand at one height. The space to the edge is 16 px, and 12 px on a phone. `tile-form.spec.ts` measures this from 150 to 260 px and from 85 to 200 %.
- **The room tile.** The ring says "in use": a sensor reports it, a lamp is on or media plays. A ring is a colour, so each reason has a sign: the word or the lamp for lights, a small triangle for media, and the dot for a sensor or for whatever else a person chose. With the dot a screen reader hears "In use". A lamp that is on has a soft pill, attention a full accent pill, an alarm a full pill and a border in the alarm colour. The humidity has a water drop. A room without a lamp has no word and no lamp while nothing needs attention ([0027](decisions/0027-lamps-states-and-rooms-without-a-lamp.md)).
- **The compact card.** The name opens the history and has a chevron. The value at the right is the switch: a pill in a target of at least 64 by 44 px, 16 px or more from the name. Its accessible name says the state and what a tap does.
- **The thick slider** (`cards/base/slider.ts`) is 44 px high. A finger up or down scrolls, sideways slides, a tap sets the value.
- **Old data** is never drawn as lit: no ring, no accent pill, no filled slider, and no control works. A room tile without a warning keeps its word in the colour of secondary text ([0026](decisions/0026-one-rule-for-what-watches.md)).
- **The line on the home** is there only when something needs attention. An alarm has a row of its own in the alarm colour with an icon. At most three names, then "+4".
- **Rows that operate something** ([0053](decisions/0053-one-form-for-a-row-that-operates.md), `.tool` in `card-styles.ts`): a helper, script, scene, button, number or choice that somebody chose, and a plug. 60 px high: a sign of 36 px in a soft square, the name, and the control at the right edge. The square is grey while the thing is off and has the soft accent when it is on. On and off is the switch of the gear menu; the sign and the switch are one style for every place, `design/row-styles.ts`. A button and a choice are at least 96 px wide, and a number is one shape of three equal parts.
- **Home with modules** ([contract 3.2](contracts/3.2-modules.md), [0056](decisions/0056-home-on-one-screen.md)) is there only when somebody turned a part of it on. It fills the screen, and folds what does not fit.
  - *Three columns from 1,100 px*: left 260 px with a light clock of 84 px, the date with the weather, and Now; in the middle the floors; right 290 px with the controls; 32 px between them. *Two columns from 760 px*: the same left column, and at the right one floor with the controls under it. *One column* below that. All of it in the size of the text.
  - *With the menu of Home Assistant open* a screen of 1,280 px has about 1,024 px for Snugboard, and then two columns. Close the menu on a wall tablet.
  - *The greeting* is there with one column: 30 px, strong, and 24 px on a phone below 360 px. The buttons go under it when its word needs the room. On a wider screen the clock takes its place, and the pencil and the gear stand at the right end of the bar.
  - *The small tile*: at least 86 px high, in a corner radius of a control. With three columns and room to spare it grows to at most 150 px, with its type up to a third larger, the same on every floor; after that fewer stand beside each other, at most 310 px wide. 18 px for the temperature, 14 px strong for the name, 12 px for the last line, 13 px strong for the number of lamps. At least 104 px wide on a phone, 135 px on a wider screen and 165 px from 1,500 px, or as wide as the longest word of a name needs. 8 px apart. Every floor has the same number beside each other.
  - *The tabs of the floors*: one surface with equal corners, 44 px high, the chosen one on the surface of what is selected.
  - *Now*: cards of at least 54 px, 8 px apart, two beside each other on a phone. A sign in a square of 34 px with the soft accent, the name in small secondary text and the value under it in strong accent text. What does not report is named in one line of secondary text under it.
  - *A warning* in Now stands first, in the colour of attention and with its sign.
  - *The heading of a list that can fold* is one button over the whole width, at least 44 px high: the label at the left, "4 more" or "Less" with an arrow at the right. When everything always shows it is a plain heading, and on a screen with three columns also when everything fits and nobody chose.
  - *The controls*: each a card of its own. A line of 62 px has a sign, the name with its state under it, and one button at the right.
  - *Accent* is for what is on, *attention* for what needs a look, and both always stand with a word that says so.
  - *Now does not announce its changes to a screen reader.* It would talk all day. It is a list that somebody reads when they want, and an alarm is announced in the line above it. Decided by the product owner, 2026-12-31.
- **Media** ([contract 3.3c](contracts/3.3c-media.md), [0056](decisions/0056-home-on-one-screen.md)) is there only when somebody turned it on.
  - *The large card* is for speakers that play together, and for one that plays and that others can join. It takes the whole width. Two halves from about 760 px: the cover of 216 px high, what plays, the buttons and "Whole group"; and at the right the list of the speakers. Under each other on a narrower screen.
  - *Its buttons* stand in the middle. Play or pause is one and a half times as wide and has the accent, the only button of a card that has.
  - *The list*: a line for each speaker with a hairline between them. The name at the left, at the right in secondary text what it does, and the switch of the gear menu. Its volume stands under it while it plays along. The one that leads has no switch.
  - *The small card* is for every other speaker, two beside each other where they fit. What it does and play or pause share one line, then its volume, then a button that unfolds the same list.
  - *While somebody slides* the numbers in the list say "will be". The sliders there move when the speaker reports.
- **Energy** ([contract 3.3d](contracts/3.3d-energy.md), [0058](decisions/0058-the-energy-page.md)) is there only when somebody turned it on.
  - *Two columns* where both fit: at the left, 1.35 times as wide, what the house does now, today and the last 24 hours; at the right the battery, the charger and the devices. Under each other on a phone. Without a right column Now and Today stand beside each other.
  - *The large numbers* are 42 px on a wide screen and 28 px elsewhere, light, with the unit small beside them. The word above a number that goes the other way has the colour of accent text.
  - *The bar of the sun* is 12 px high: accent for the house, three greys for the car, the battery and the grid, each with its name and number under it.
  - *The graph*: the sun as an area in the accent, the house as a line in the colour of text. With one line only, that one is the area.
  - *It fits on a wall tablet* of 1280 by 800 px and by 752 px, also with the wider letters of another device. So the graph is lower there and the list of devices shorter: four, and three. On a screen of at least 900 px high the graph takes the room that is left, to at most 460 px, and 300 px on an upright tablet.
  - *A choice with at most four options* is a row of equal buttons there. The chosen one has the border of every chosen button.
- **A tablet at rest** ([contract 3.3e](contracts/3.3e-rest.md), [0060](decisions/0060-the-wall-tablet-at-rest.md)) is the one screen without the background that a person chose: always black, in `design/rest-styles.ts`.
  - *By day*: the time at most 230 px high, thin, in the middle; the date and the weather under it in grey; then rows with a hairline. A row that needs attention has the orange border, the sign and bold words.
  - *At night*: only the time, in a dark red of 3.1 to 1 on black. That is enough for letters of 24 px and larger, and nothing smaller stands there.
  - *An alarm* fills the screen with red, with white letters: the large sign, what it is, where and since when. It does not blink, and it is never a colour alone.
  - *It jumps* to another place every minute, at most 12 px from the middle. There is no movement, also for who did not ask for less.
- **The navigation** has four items, and Media and Energy while they are on. On a phone with all six Lamps is not in it ([0059](decisions/0059-lamps-leaves-the-bar-on-a-phone.md)); Home has a row to it under the rooms then, 60 px high, with the sign, the word, how many are on and the arrow. On a tablet all six stand in one row from 768 px. Each is an icon with a word of at least 44 by 44 px. The current one has a surface and `aria-current`. Security has a sign when something needs attention: a triangle for an alarm, an exclamation mark otherwise.
- **The edit bar** stands in the place of the navigation while a person changes the dashboard: for whom it is at the left, Cancel and Done at the right, a problem in strong text under it ([contract 2.3a](contracts/2.3a-edit-base.md)). An alarm stands above all of it, in red with its sign, on every page where somebody changes something: until 3.3e only the pencil of Home showed one.
- **Changing the home** ([contract 2.4](contracts/2.4-pencil.md)). Every room is a picture of its tile with a row of buttons under it: two arrows and Hide. A hidden room has a dashed line in the colour of muted text. A room that somebody holds has the accent colour around it and a shadow. The rooms shake 0.4 degrees, for less than three seconds, and not when less movement is asked.
- **Nothing jumps.** A page puts its things in order when it opens. Only an alarm, or a thing that is added or removed, changes the order after that. When nobody has touched the page for five minutes it puts them in order again, but not while a control inside it has the focus. Just after cards changed places, a press does nothing for 0.8 seconds.
- **How it looks** ([contract 2.3b](contracts/2.3b-gear-menu.md)). The gear opens one page of choices with two real rooms on top as an example. Choices that belong together have one of three forms ([0046](decisions/0046-the-setup-is-one-card.md), `edit/picks.ts`). **Pictures** of one width in a grid, for what you choose with your eyes: the size of the text and the fonts as "Aa", a background as a small page with a tile that is on and one that is off. The chosen one has a border of the accent colour, the soft accent as its fill, and a tick in a circle in the corner. The tick has a line of its own above the picture, so it never touches it. **Rows with a round mark** in one list with a border, for one of several. **Rows with a switch** and a short explanation under the word, for on and off. What a choice brings along, such as the colour picker, stands under it. The round buttons next to the title are 12 px apart.
- **The setup** ([contract 2.2](contracts/2.2-setup.md)). One card in the middle of the page, at most nine tiles wide, with a corner of 28 px. At the left the question, with 32 px around it: a cross, the progress and Skip in one row, the question as the only title, for whom it is in the colour of secondary text, the choices, and at the end Back and one wide main button. At the right, over two fifths of the width, "How it looks": a small Home that follows every answer. On a phone the page itself is the card, without a border and without the example. Nothing in the example looks like an alarm.
- **The invitation to the setup** is a card between the line for what needs attention and the rooms: a title, one sentence, "Not now" and "Start". Start is the main button. On a phone the two buttons share the width under the text.
- **The colour picker** ([0038](decisions/0038-our-own-colour-picker.md)). Ten ready colours as circles of 44 px, in two rows of five; the chosen one has a ring and a tick. Two sliders with a track of 24 px and a round thumb with a white and a black ring, in a target of 44 px. The part for red has stripes in the colours of the page and the text. Every colour is drawn as the background really gets it. The field for a code is folded.
- **No word claims safe or secure.** The Security page says how many things report and that nothing needs attention, and only when that is known of every one of them.

## Motion

<!-- generated:motion -->

| Name | Value | Variable |
|---|---|---|
| `fast` | 120ms | `--sb-duration-fast` |
| `normal` | 200ms | `--sb-duration-normal` |
| `slow` | 320ms | `--sb-duration-slow` |
| `standard` | `cubic-bezier(0.2, 0, 0, 1)` | `--sb-easing-standard` |

<!-- /generated:motion -->

## Icons

<!-- generated:icons -->

Source: https://github.com/google/material-design-icons, pinned at commit 10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7.

| Name | Upstream file |
|---|---|
| `home` | `symbols/web/home/materialsymbolsoutlined/home_24px.svg` |
| `light` | `symbols/web/lightbulb/materialsymbolsoutlined/lightbulb_24px.svg` |
| `light-on` | `symbols/web/lightbulb/materialsymbolsoutlined/lightbulb_fill1_24px.svg` |
| `door-open` | `symbols/web/door_open/materialsymbolsoutlined/door_open_24px.svg` |
| `motion` | `symbols/web/sensors/materialsymbolsoutlined/sensors_24px.svg` |
| `temperature` | `symbols/web/thermostat/materialsymbolsoutlined/thermostat_24px.svg` |
| `humidity` | `symbols/web/water_drop/materialsymbolsoutlined/water_drop_24px.svg` |
| `attention` | `symbols/web/priority_high/materialsymbolsoutlined/priority_high_24px.svg` |
| `alarm` | `symbols/web/warning/materialsymbolsoutlined/warning_fill1_24px.svg` |
| `unavailable` | `symbols/web/signal_disconnected/materialsymbolsoutlined/signal_disconnected_24px.svg` |
| `loading` | `symbols/web/hourglass_empty/materialsymbolsoutlined/hourglass_empty_24px.svg` |
| `stale` | `symbols/web/schedule/materialsymbolsoutlined/schedule_24px.svg` |
| `silent` | `symbols/web/sensors_off/materialsymbolsoutlined/sensors_off_24px.svg` |
| `blinds` | `symbols/web/blinds/materialsymbolsoutlined/blinds_24px.svg` |
| `blinds-closed` | `symbols/web/blinds_closed/materialsymbolsoutlined/blinds_closed_24px.svg` |
| `garage` | `symbols/web/garage_door/materialsymbolsoutlined/garage_door_24px.svg` |
| `gate` | `symbols/web/gate/materialsymbolsoutlined/gate_24px.svg` |
| `door-closed` | `symbols/web/door_front/materialsymbolsoutlined/door_front_24px.svg` |
| `window` | `symbols/web/window/materialsymbolsoutlined/window_24px.svg` |
| `add` | `symbols/web/add/materialsymbolsoutlined/add_24px.svg` |
| `remove` | `symbols/web/remove/materialsymbolsoutlined/remove_24px.svg` |
| `music` | `symbols/web/music_note/materialsymbolsoutlined/music_note_24px.svg` |
| `play` | `symbols/web/play_arrow/materialsymbolsoutlined/play_arrow_24px.svg` |
| `pause` | `symbols/web/pause/materialsymbolsoutlined/pause_24px.svg` |
| `stop` | `symbols/web/stop/materialsymbolsoutlined/stop_24px.svg` |
| `next` | `symbols/web/skip_next/materialsymbolsoutlined/skip_next_24px.svg` |
| `previous` | `symbols/web/skip_previous/materialsymbolsoutlined/skip_previous_24px.svg` |
| `volume` | `symbols/web/volume_up/materialsymbolsoutlined/volume_up_24px.svg` |
| `volume-off` | `symbols/web/volume_off/materialsymbolsoutlined/volume_off_24px.svg` |
| `power` | `symbols/web/power_settings_new/materialsymbolsoutlined/power_settings_new_24px.svg` |
| `bolt` | `symbols/web/bolt/materialsymbolsoutlined/bolt_24px.svg` |
| `camera` | `symbols/web/videocam/materialsymbolsoutlined/videocam_24px.svg` |
| `camera-off` | `symbols/web/videocam_off/materialsymbolsoutlined/videocam_off_24px.svg` |
| `lock` | `symbols/web/lock/materialsymbolsoutlined/lock_24px.svg` |
| `lock-open` | `symbols/web/lock_open/materialsymbolsoutlined/lock_open_24px.svg` |
| `lock-moving` | `symbols/web/lock_clock/materialsymbolsoutlined/lock_clock_24px.svg` |
| `shield` | `symbols/web/shield/materialsymbolsoutlined/shield_24px.svg` |
| `shield-armed` | `symbols/web/shield_lock/materialsymbolsoutlined/shield_lock_24px.svg` |
| `fan` | `symbols/web/mode_fan/materialsymbolsoutlined/mode_fan_24px.svg` |
| `vacuum` | `symbols/web/vacuum/materialsymbolsoutlined/vacuum_24px.svg` |
| `battery` | `symbols/web/battery_full/materialsymbolsoutlined/battery_full_24px.svg` |
| `battery-low` | `symbols/web/battery_alert/materialsymbolsoutlined/battery_alert_24px.svg` |
| `smoke` | `symbols/web/detector_smoke/materialsymbolsoutlined/detector_smoke_24px.svg` |
| `co` | `symbols/web/detector_co/materialsymbolsoutlined/detector_co_24px.svg` |
| `gas` | `symbols/web/gas_meter/materialsymbolsoutlined/gas_meter_24px.svg` |
| `heat` | `symbols/web/local_fire_department/materialsymbolsoutlined/local_fire_department_24px.svg` |
| `leak` | `symbols/web/water_damage/materialsymbolsoutlined/water_damage_24px.svg` |
| `valve` | `symbols/web/valve/materialsymbolsoutlined/valve_24px.svg` |
| `siren` | `symbols/web/notifications_active/materialsymbolsoutlined/notifications_active_24px.svg` |
| `other` | `symbols/web/devices_other/materialsymbolsoutlined/devices_other_24px.svg` |
| `close` | `symbols/web/close/materialsymbolsoutlined/close_24px.svg` |
| `menu` | `symbols/web/menu/materialsymbolsoutlined/menu_24px.svg` |
| `back` | `symbols/web/arrow_back/materialsymbolsoutlined/arrow_back_24px.svg` |
| `forward` | `symbols/web/chevron_right/materialsymbolsoutlined/chevron_right_24px.svg` |
| `pencil` | `symbols/web/edit/materialsymbolsoutlined/edit_24px.svg` |
| `visible` | `symbols/web/visibility/materialsymbolsoutlined/visibility_24px.svg` |
| `hidden` | `symbols/web/visibility_off/materialsymbolsoutlined/visibility_off_24px.svg` |
| `gear` | `symbols/web/settings/materialsymbolsoutlined/settings_24px.svg` |
| `washer` | `symbols/web/local_laundry_service/materialsymbolsoutlined/local_laundry_service_24px.svg` |
| `dishwasher` | `symbols/web/dishwasher_gen/materialsymbolsoutlined/dishwasher_gen_24px.svg` |
| `car` | `symbols/web/directions_car/materialsymbolsoutlined/directions_car_24px.svg` |
| `bin` | `symbols/web/delete/materialsymbolsoutlined/delete_24px.svg` |
| `tv` | `symbols/web/tv/materialsymbolsoutlined/tv_24px.svg` |
| `print` | `symbols/web/print/materialsymbolsoutlined/print_24px.svg` |
| `clock` | `symbols/web/schedule/materialsymbolsoutlined/schedule_24px.svg` |
| `cloudy` | `symbols/web/cloud/materialsymbolsoutlined/cloud_24px.svg` |
| `sunny` | `symbols/web/sunny/materialsymbolsoutlined/sunny_24px.svg` |
| `partly` | `symbols/web/partly_cloudy_day/materialsymbolsoutlined/partly_cloudy_day_24px.svg` |
| `rainy` | `symbols/web/rainy/materialsymbolsoutlined/rainy_24px.svg` |
| `snowy` | `symbols/web/weather_snowy/materialsymbolsoutlined/weather_snowy_24px.svg` |
| `thunder` | `symbols/web/thunderstorm/materialsymbolsoutlined/thunderstorm_24px.svg` |
| `foggy` | `symbols/web/foggy/materialsymbolsoutlined/foggy_24px.svg` |
| `windy` | `symbols/web/air/materialsymbolsoutlined/air_24px.svg` |
| `night` | `symbols/web/bedtime/materialsymbolsoutlined/bedtime_24px.svg` |
| `scene` | `symbols/web/palette/materialsymbolsoutlined/palette_24px.svg` |
| `press` | `symbols/web/touch_app/materialsymbolsoutlined/touch_app_24px.svg` |
| `number` | `symbols/web/tune/materialsymbolsoutlined/tune_24px.svg` |
| `choice` | `symbols/web/format_list_bulleted/materialsymbolsoutlined/format_list_bulleted_24px.svg` |
| `automation` | `symbols/web/smart_toy/materialsymbolsoutlined/smart_toy_24px.svg` |
| `flag` | `symbols/web/flag/materialsymbolsoutlined/flag_24px.svg` |

<!-- /generated:icons -->

## Placeholders, Wouter decides

**Undoing while somebody changes the dashboard** is in three places, and each has one name everywhere: Cancel in the bar forgets what was not saved yet, Show brings back one hidden thing, and Start again in the gear menu takes away all own changes.

These choices are not in the source of the look, or are a matter of taste. Each is a safe, easy-to-undo placeholder that lives only in the tokens or the shared styles, never loose in a card. Change the value in the file named, run `node frontend/src/design/generate.ts`, and the check keeps the contrast honest.

| Placeholder | Where it lives | How to undo |
|---|---|---|
| Focus colour equals the main text colour of each theme | `focus` in `colors.ts` | Change the `focus` value per theme; the check needs 3.05 on every surface |
| Durations 120, 200 and 320 ms, one standard easing | `motion.ts` | Change the numbers or the curve |
| The words of the shared parts: "Not reporting" ("Meldt niet"), "Old data" ("Oude gegevens"), the words for the kinds of things (for example "Garage door", Dutch "Afdekking" for a cover) and for the actions in the dialog, "Position:" ("Stand:"), "Tilt:" ("Kanteling:"), and the note "This extra step only prevents a wrong tap." ("Deze extra stap voorkomt alleen een verkeerde tik.") | `kind`, `actions`, `notice`, `dialog` in `i18n/en.ts` and `i18n/nl.ts` | Change the words; a unit test keeps them plain text and free of claims of security |
| The dialog waits 800 ms before the confirm control works, swaps the buttons when the first tap is within 24 px of it, and puts focus on Cancel | `CONFIRM_DELAY_MS`, `NEAR_TAP_PX` in `cards/base/deliberate-plan.ts`; the layout in `cards/base/deliberate-dialog.ts` | Change the numbers or the styles; the tests use the constants |
| A hold is 500 ms and may move 10 px | `HOLD_MS`, `HOLD_MOVE_PX` in `cards/base/tap-hold.ts` | Change the numbers |
| A picture whose file name has anything but plain letters, digits and `. _ ~ - /` is not shown (the icon shows instead), also when the name is fine for Home Assistant | `PATH` in `cards/base/url.ts` | Widen the pattern; the url tests must still pass |
| Home with modules ([0045](decisions/0045-the-block-on-top-of-home.md)): the greetings and their hours (0, 6, 12 and 18 o'clock), a clock of 24 hours in both languages, the list of sixteen signs, the words "4 more", "Less" and "All lamps", how many rows stay when Now folds (two), the line "Not known now" ("Nu niet bekend"), and "Extras" ("Extra's") as the name in the gear menu | `modules/words.ts`, `modules/greeting.ts`, `modules/facts.ts`, `SIGNS` in `modules/options.ts`, `modules/fit.ts`, `modules` in `i18n/en-edit.ts` and `i18n/nl-edit.ts` | Change the words or the number |
| Label letter-spacing 0.04 em | `tracking.label` in `scales.ts` | Change the number |
| Breakpoints 600 and 1024 px | `breakpoint` in `first-scales.ts` | Change the numbers |
| Loading shows pulsing placeholder bars, still when motion is reduced | `states.ts`, `skeleton` cue | Change the `loading` cue and the bar style in `stateStyles` |
| Icon sizes 16, 20 and 24 px | `iconSize` in `scales.ts` | Change the numbers |
| Without a choice the font of the device, without the extra font the reference lists | `fontFamily` in `scales.ts` | Add a system font name to the stack |
| Two fonts to choose, Atkinson Hyperlegible Next and Nunito, in the weights 300 to 600 | `FONTS` in `design/look.ts`, `design/fonts.ts`, `scripts/make_fonts.py` | See [0043](decisions/0043-a-choice-of-font-and-a-way-back.md) |
| No alarm, signal or muted text on a button surface | `CONTRAST_RULES` in `tokens.ts` | Add rules for those pairs; colours that fail are then shifted again |
| Something that watches over the house (all that the Security page counts) and is unavailable or unknown shows the attention look with the word "Check sensor", never "Off" or "2 on" | `summariseRoom` in `cards/room-state.ts` and `checkSensor` in `cards/strings.ts` | Remove the `silent` branch in `summariseRoom`; the room then reads as before |
| The lamp sign of a tile whose pill is not the lamp (attention, alarm, unavailable) is the last of the signs in the row of the name | `.lamp-icon` in `cards/room-tile.ts` | Leave the sign out; the lamp is then only the pill (on and off) and those rooms have no lamp button |
| While the lights of a room are switched, the tile shows the word "Switching" ("Schakelt") in the place of the humidity | `news` in `cards/room-tile.ts` and `switching` in `cards/strings.ts` | Show something else there. The tile must react within 100 ms, so not nothing |
| When some lights fail, the same place says "1 of 3 failed" ("1 van 3 mislukt") until the next tap | `failedSome` in `cards/strings.ts` | Change the words |
| The Dutch word for an unavailable room is "Geen data", because "Niet beschikbaar" was cut off | `unavailable` in `cards/strings.ts` | Put the old word back; it is then cut off on a tablet and a desktop |
| A tile says "Needs attention" ("Vraagt aandacht") for a warning that is not about something open: an unlocked lock, a vibration, an alarm panel that waits | `look` in `i18n/en-first.ts` and `nl-first.ts` | Change the words |
| The Dutch text for a silent sensor is "Check sensor", like the English one, because "Controleer sensor" needs two lines in a tile | `checkSensor` in `cards/strings.ts` | Change the word; the tile then shows it on two lines and nothing is cut |
| A state word that does not fit next to the temperature goes under it, at the right, and the tile grows when it has to | `.top` in `cards/room-tile.ts` | Choose a shorter word, or show no temperature in that state. Never cut the word |
| A light that is unavailable is named in the label of the lamp button always, and on the tile only after a tap ("1 unavailable", "1 zonder data") | `outcome` in `cards/room-tile.ts` | Show it always in that place; the humidity then gives way to it |
| When no light of a room reports, the pill says "Unavailable" and not "Off", also when a thermometer still works | `summariseRoom` in `cards/room-state.ts` | Remove the branch; the room then says "Off" without knowing it |
| From about 250 px the humidity stands in the row of the name, and on a narrower tile on a line of its own. A message about the lamp, "Offline" or "Old data" takes its place | `--turn` in `cards/room-tile.ts` | Change the calculation. It goes by the width of the tile, so that all tiles of a grid do the same |
| A lamp that gave no answer in time says "No answer" ("Geen antwoord") and not "failed". Every message about a tap goes away after 20 seconds | `noAnswer` in `cards/strings.ts`, `LAMP_RESULT_MS` in `cards/lamps.ts` | Change the words or the number |
| The bottom navigation floats at the bottom of the window while the page scrolls, and a focused control under it is scrolled up | `position: sticky` on `.nav` and `keepFocusClear` in `layout/frame.ts` | Remove both: the navigation then sits at the end of the page and covers nothing |
| Phone: the columns follow the width, as before (one column up to 365 px, two from 398 px), and the contract line "one column on a phone" holds for the demo at 390 px | `grid-template-columns` in `layout/grid.ts` | Allow one column only when the screen type is `phone`: add a `screen` property to the grid and a rule for it |
| The smallest tile is 177 px wide | `minmax(...)` in `layout/grid.ts` | Change the calculation; never below 150 |
| A band of 32 px (the space token 7) around a border where the screen type does not change | `SETTLE_MARGIN` in `layout/screen.ts` | Change the token, or 0 for the strict border; a scroll bar can then make the layout flip |
| The choice of this device is kept until it is changed, with no expiry, and `auto` is stored as the word `auto` | `writeScreenChoice` in `layout/device-store.ts` | Remove the item for `auto` (the lint then also has to allow `removeItem`) |
| The demo's choice "Screen" is the last in the bar, with the words Automatic, Phone, Tablet, Desktop (Automatisch, Telefoon, Tablet, Desktop) | `screens` in `demo/strings.ts`, `bar` in `demo/root.ts` | Change the words or the place |
| A card says a result for 20 seconds, then clears it | `MESSAGE_MS` in `cards/base/item-card.ts` | Change the number |
| "Last changed ... ago" shows always for a door, window, garage door and gate (sensor or cover), motion and a lock; only once older than 24 hours for an alarm panel, smoke, CO, gas, heat, leak, temperature and humidity; never on the card for the other kinds, where the history pop-up shows it at the top | `OLD_AFTER_MS`, `ALWAYS` and `WHEN_OLD` in `cards/base/age.ts`, `renderAge` in `cards/history/history-dialog.ts` | Change the number or move a kind between the lists |
| A silent item ("Not reporting": unavailable, unknown) shows "No report for at least 3 hours" instead of "Last changed": Home Assistant sets that time when the state became unavailable and again when it restarts, so only a lower bound is true. No time, or under a minute: nothing. Applies to every kind | `ageText` in `cards/base/age.ts`, `formatSpan` in `i18n/format-relative.ts` | Show "Last changed" (reads as if it still reports) or drop the sentence |
| Repeated taps on a plus or minus are added up and sent once, 600 ms after the last | `WANTED_DELAY_MS` in `cards/base/wanted.ts` | Change the number |
| A slider sends on release only, not while dragging | `slider-commit` in `cards/base/slider.ts` | Send on `input` (this raises the number of calls) |
| A silent device hides its controls and shows "Not reporting" with the attention tone for a safety kind | `isSilent` and `describe` in `cards/base/item-card.ts` | Show the controls disabled |
| The history opens with a tap on the name, which has a chevron, or on a whole row. A screen reader hears "History of ..." ("Geschiedenis van ..."), and in a row "Show the history" ("Toon de geschiedenis") | `history` and `showHistory` in `i18n/en-cards.ts` and `nl-cards.ts` | Change the words |
| The switch of a card is called "71%, switch Desk lamp on or off" ("71%, Bureaulamp aan- of uitzetten") for a screen reader | `toggle` in `i18n/en-cards.ts` and `nl-cards.ts` | Change the words |
| A finger must move 8 px before the slider knows its direction | `SLOP_PX` in `cards/base/slider.ts` | Change the number |
| Rooms with media that plays say "Playing" ("Speelt") to a screen reader, and to everybody with "Words next to signs" | `playing` in `i18n/en-first.ts` and `nl-first.ts` | Change the words |
| The words of all cards of 1.4 to 1.7, for example Dutch "Aan, thuis" for the alarm and "Niet laag" for a battery that reports only low or not low | `cards` in `i18n/en-cards.ts` and `i18n/nl-cards.ts` | Change the words; the unit test keeps them free of claims of security |
| The demo code for the lock and alarm cards is 1234; any other code is rejected | `DEMO_CODE` in `demo/services.ts` | Change the number |
| In the demo a lock takes 1.5 s, an alarm 2 s, a cover or valve 3 s to reach its state | `LOCK_MS`, `ARM_MS`, `MOVE_MS` in `demo/services.ts` | Change the numbers |
| The demo view "Cards" lists at most 60 cards per kind and leaves out hidden and settings entities, except safety kinds | `MAX_PER_KIND` and `shown` in `demo/cards-view.ts` | Change the number or the rule |
| When a file of our own code does not arrive: "Part of the page could not be loaded.", with "Try again" and "Reload the page" | `load` in `i18n/en-first.ts` and `nl-first.ts`, `cards/load-failure.ts` | Change the words, or reload by itself |
| The words of the edit bar, and that it takes the place of the navigation | `i18n/en-edit.ts` and `nl-edit.ts`, `edit/edit-bar.ts` | Change the words |
| A door inside, and a thing off the Security page, are quiet on the tile of the room too. An alarm still shows | `counts` in `data/security.ts` | Leave `counts` out of `speaksOnTile` |
| A sensor that must be there and is gone stands on the Security page under its id, because Home Assistant forgot its name | `gone` in `data/model.ts` | Keep the name with the settings; that changes the format |
| Until the safety settings are read, the lamp button of a room does nothing and everything else asks first | `lightIds` in `cards/room-state.ts` | Let the button wait and then act |
| The place and the words of the safety settings: a button at the bottom of Security, for administrators only | `pages/security-page.ts`, `i18n/en-safety.ts` and `nl-safety.ts` | Move the button, change the words |
| A room without a thermometer shows nothing in place of its temperature, and no dash | `temperature` in `cards/room-tile.ts` | Show the dash always |
| A hidden lamp does not count on the tile of its room | `add` in `data/model.ts` | Count it |
| Something from another room does not count on the tile, and Lamps and Climate show it once, in its own room | `extrasOf` in `data/order.ts` | Add the extras to the items of the room |
| The words of the pencil of a room, and that every thing is a line with buttons instead of its card | `i18n/en-room.ts` and `nl-room.ts`, `edit/room-page.ts` | Change the words, or draw the card |
| A state is old after 6 hours, 12 hours, 1, 2, 3 or 7 days | `HOURS` in `edit/safety.ts` | Change the list |
| The size limits: 116.5 kB for the first load of the panel, 73.4 kB for a page after it, 42.7 kB for the edit mode, 23.4 kB more for the gear menu, 20.1 kB more for the safety settings, 23.4 kB more for the pencil of a room, 17.2 kB more for the page with the files, 32.6 kB more for the setup, 81.5 kB more for the page Extras, 132.1 kB for the pages with every card, 79.8 kB for our own code in the first load of the demo page | `LIMITS` in `scripts/first-load-lib.mjs` | Change the numbers |
| A garage door or gate that is open (or opening, or closing) or silent makes the room ask for attention like a door, as a binary sensor and as a cover. This changes the approved room tile: such a room no longer looks fine | `securityLevel` in `data/security.ts` | This is one rule with the Security page now ([0026](decisions/0026-one-rule-for-what-watches.md)); a change there changes the page too |
| On old data a room with a door, a window or a detector says "Not known" instead of "Off" or "2 on", in the look of "Unavailable". A door that is open and an alarm stay as they are. This changes the approved room tile | `notKnown` in `cards/room-state.ts` | Leave out the three lines with `notKnown` |
| On old data a calm lock, door, detector, alarm panel or battery says "Not known" with the last known state under it | `describe` in `cards/base/item-card.ts`, `isReliedOn` in `data/security-page.ts` | Change the words; the rule itself is a safety rule |
| "Old data" on the room tile has the icon of the shared notice (a clock) before the words. This changes the approved room tile | the `stale` line of `news()` in `cards/room-tile.ts` | Remove the `firstIcon(NOTICE_ICONS.stale)` part |
| "Open" and "Close" of a blind have no icon, because the two blind icons look almost the same | `controls` in `cards/items/cover-card.ts` | Add `icon: "blinds"` and `icon: "blinds-closed"` to the two buttons |
| A moment that is shown as a date and time without a clock to compare to ("Last changed 3 Oct 2025, 14:05", "No report since ...", the day labels of the history) says its year, unless the time of Home Assistant is known and the moment is in the same year. Without the time of Home Assistant "this year" is not known either, so the year is always said | `formatMoment` in `i18n/format-relative.ts`, `formatDay` in `cards/history/format.ts` | Leave the year out in `formatMoment` and `formatDay` again; a moment of last year then reads like one of this year |
| A number that rounds to zero reads 0, never "-0" or "-0%" | `formatNumber` in `i18n/format.ts` and `formatReported` in `i18n/format-reported.ts` | Remove the zero check; the browser then writes the minus sign |
| A raw state that reads exactly like one of our words ("idle" of a sensor) is said in our word for the language of the page ("Rust"); any other text stays as the device said it | `ownWordFor` in `cards/base/state-text.ts` | Remove `ownWordFor`; the English word then shows in a Dutch page |
| A unit test fails when a Dutch text equals the English one, apart from a short list of words that really are the same ("Open", "Camera", "Check sensor", ...) | `SAME_IN_BOTH` in `tests/unit/i18n/messages.test.ts` | Add the word to the list, with a reason |
| An armed alarm panel (any armed state) is calm: the tone is idle, so its pill is plain and not the accent pill of attention; it keeps the shield icon and its word. Arming, pending and disarming keep attention | `LOOK` in `cards/items/alarm-card.ts` | Set the tone of the armed states to `active` again; the card then has the accent pill |
| A sensor that is no kind of ours (kind "other", domain sensor) says "Measurement" ("Meting") in the fallback card; other things of kind "other" keep "Device" | `face` in `cards/items/fallback-card.ts` and `fallback.measurement` in the words | Remove the branch; the card then says "Device" |
| The name on a room tile is never cut: it wraps on as many rows as it needs and the tile grows, as it does for a state word. This replaces the limit of two rows | `.name` in `cards/room-tile.ts` | Add the line clamp of two rows again (`-webkit-line-clamp: 2`); a long name is then cut with an ellipsis |
| The switch of a group turns everything off when at least one light is on | `toggle` in `cards/items/lamp-card.ts` | Turn everything on when at least one is off |
| "Motion" and "No motion" have the same icon and differ by word and colour | `face` in `cards/items/motion-card.ts` | Add a second icon |
| A temperature or humidity shows at most one decimal | `MAX_DIGITS` in `cards/items/reading-card.ts` | Change the number |
| Stopping a door or a window that is a cover asks for the confirmation; a garage door or a gate that moves stops at once (D10) | `STOP_AT_ONCE_CLASSES` in `home/deliberate.ts` | Add `door` and `window` to the list |
| A locked lock is quiet, an unlocked or moving lock has the accent colour, a jammed lock has the alarm look | `LOOK` in `cards/items/lock-card.ts` | Change the tones |
| "Open the latch" is a button of its own on a lock that supports it | `controls` in `cards/items/lock-card.ts` | Leave the button out |
| The code field always takes letters for a lock, also when the lock only wants digits: we never read the format, because it is a pattern from the house | `codeFor` in `cards/items/lock-card.ts` | Show digits when the format is one of a few known texts |
| An alarm panel says "Sent" after an accepted call until it reports something new, because Home Assistant can refuse a code in silence | `sentOn` in `cards/items/alarm-card.ts` | Remove the line, or say something after a time |
| A battery is low at 20 % or less | `cards/items/battery-card.ts` | Change the number |
| A thermostat goes up and down by the step that Home Assistant reports, and by 1 degree when it reports none; the unit is a plain "°" | `cards/items/climate-card.ts` | Change the step or add C or F |
| Controls that make no sense while a device is off (target temperature, speed of a fan) are hidden, not disabled | `controls` in `cards/items/climate-card.ts` and `fan-card.ts` | Show them disabled |
| A media player hides its title and picture when the data is old, and has no volume slider when no volume is known | `cards/items/media-card.ts` | Show them with the words "Old data" |
| The buttons of a vacuum have words and no icons | `cards/items/vacuum-card.ts` | Add icons |
| The history says "around" a time next to the highest and lowest value: it is the start of the block that holds it, about 15 minutes wide for 24 hours, 1 hour for 7 days and 4 hours for 30 days | `atTime` in `i18n/en-cards.ts` and `nl-cards.ts`, `PERIOD_BUCKETS` in `cards/history/periods.ts` | Show the block as a range, or ask for more blocks |
| In the history, on, open, detected, unlocked and low have the accent colour, everything else is grey, and a time without a report has a dashed border | `ACTIVE` in `cards/history/spans.ts`, `history-styles.ts` | Change the list or the colours |
| A value that did not change is drawn as a flat line, not as a gap. While Home Assistant itself was off the line goes on too, because it stores nothing about that time | `bucketsOf` in `home/ha/history.ts` | Leave the block out, which makes a steady sensor look silent |
| The history lists at most 100 changes and says how many older ones are left out | `LIST_LIMIT` in `cards/history/spans.ts` | Change the number |
| The fallback card shows a state in full, at most 255 characters, and 12 of a unit | `STATE_LIMIT` and `UNIT_LIMIT` in `cards/base/state-text.ts` | Change the numbers |
| The fallback card says the states that Home Assistant defines in our words (Open, Away, Update available, Not running ...), moments in the language and zone of the person ("Last used ..." for a button or scene), numbers with the digits as reported, and other text unchanged | `cards/base/state-text.ts`, `data/state-words.ts`, `cards.states` in `i18n/en-cards.ts` and `nl-cards.ts` | Show the raw text, as before |
| Unknown text is made readable ("not_running" becomes "Not running") only when it is lower case words with underscores, and not when the result is one of our words that say closed, locked, clear or fine: then it stays as the device wrote it | `readable` and `approvalWords` in `cards/base/state-text.ts` | Never change the text, or change it always (a sensor that says `closed` would then look like our "Closed") |
| The theme follows the device: White for a light one, Black otherwise. Grey and Pastel wait for the settings of phase 2 | `panel.ts` | Return one fixed theme |
| The words of the pages: "Home", "Lamps", "Climate", "Security" ("Thuis", "Lampen", "Klimaat", "Beveiliging"), "Needs a look", "not reporting", "32 things are in no room" | `shell` in `i18n/en-first.ts` and `nl-first.ts`, `i18n/en-pages.ts`, `i18n/en-security-line.ts` and the Dutch files next to them | Change the words; the tests keep them free of claims |
| The line on the home names at most three things | `NAMES` in `pages/home-page.ts` | Change the number |
| A part of the page that does not arrive counts as failed after 15 seconds | `PART_TIMEOUT_MS` in `app/load-part.ts` | Change the number |
| Contrast margin of 0.05 | `CONTRAST_MARGIN` in `contrast.ts` | Set it to 0; WCAG itself needs no margin |
| What needs a look is orange in every theme, also in pastel, where it was pink ([0037](decisions/0037-a-colour-of-your-own.md)) | `attention` in `colors.ts` | Give it another value per theme; the check needs 4.5 on every plain surface |
| A colour within 21 degrees of red is not accepted in the gear menu | `NEAR` in `edit/near-alarm.ts` | Change the number; a test measures the distance to the alarm colours |
| The ten ready colours of the colour picker | `READY` in `design/schemes.ts` | Change a colour; a test keeps them away from red and from each other |
| The setup is offered in a card above the rooms on Home, with "Start" and "Not now", in the order you, your language, house, rooms, doors ([0042](decisions/0042-order-of-the-setup-and-words-next-to-signs.md), [0046](decisions/0046-the-setup-is-one-card.md), [2.2](contracts/2.2-setup.md)) | `app/invite.ts`, `setup` in `edit/editor.ts` | Change the place in `pages/home-page.ts`, or the order in `setup` |

## Decision log

| # | Date | Decision | Reason | Argument against | Decided by |
|---|---|---|---|---|---|
| D35 | 2027-01-02 | On Energy the bar of the sun has one accent and three greys, and every part has its name and number under it ([contract 3.3d](contracts/3.3d-energy.md)) | So was the sketch that Wouter chose, and a colour for each part would take the colours of warnings | Greys beside each other are hard to tell apart without the words | Wouter, by the sketch |
| D34 | 2027-01-01 | On the Media page the volume of one speaker stands under its name ("Volume 34%") and its slider has no label of its own. Only the slider of a whole group has the label above the track, as in D33. A cover is a square, never a strip ([contract 3.3c](contracts/3.3c-media.md)) | The title of the card said the name already, and a group with the speaker beside it fits on a tablet | Two places for the number of a slider on one card | The product owner |
| D33 | 2027-01-01 | The sliders of Media have the form of every other slider: the label stands above the track ([contract 3.3c](contracts/3.3c-media.md)). A speaker that asks first is not moved by the slider of its group | One form of a slider; one question would cover several speakers at once | The sketch had the label in the track | The form by Wouter ([0056](decisions/0056-home-on-one-screen.md)); these two by the phase owner, agreed with the product owner |
| D32 | 2027-01-01 | Home with modules fills the screen: clock and Now, the floors, and the controls beside each other, and tabs for the floors when it is narrower. It shows as much as fits, and folds the rest under a heading; a warning never folds ([0056](decisions/0056-home-on-one-screen.md)). It replaces the form in D26 | Everything that somebody uses is there at once, and a large screen is not empty | The same Home looks different on every screen, and small tiles say less at a glance | Wouter |
| D31 | 2027-01-01 | Every row that operates something has one form: 60 px high, a sign in a soft square at the left, and one shape of control with one right edge. On and off is the switch of the gear menu ([0053](decisions/0053-one-form-for-a-row-that-operates.md)) | Unevenness is what people see first, and one form is less to keep | A number has no border that says "type here" | The product owner |
| D30 | 2027-01-01 | The remote of a TV is a page of its own. Its keys stand in three columns: back and home, the arrows with OK, and the volume. They share the width, at least 44 px. Only the arrows and the volume repeat while they are held ([0051](decisions/0051-the-form-of-the-tv-remote.md)) | Keys are found by their place while somebody looks at the TV, and everything fits without scrolling | Dimming a lamp during a film takes more taps | A vote, twice 2-1 |
| D29 | 2027-01-01 | A choice of at most eight options on a control unfolds our own rows with a round mark; only a longer one has the list of the browser. The page Extras and the lists of a room use the rows, pictures and switches of the setup ([0048](decisions/0048-the-form-of-the-controls.md), the addition). It narrows the exception in D25 | One form for a choice in the whole dashboard | Two forms of a choice on one page, by the number of options | The product owner; that the rows unfold by the phase owner |
| D28 | 2027-01-01 | The room tile has the temperature and the pill on its top line, the name with its signs at the bottom, and the humidity last. There is a smaller size of text, 85 % ([0046](decisions/0046-the-setup-is-one-card.md)) | The pill stood at the left against the name when it did not fit, and nobody could choose smaller text | On a narrow tile a line can be empty so that the names stand at one height | Wouter found both; the form by the product owner |
| D27 | 2027-01-01 | The setup is one card in the middle, with a small Home beside it that follows every answer; on a phone the card is alone. Choices are equal pictures, rows with a round mark or rows with a switch, in the gear menu too ([0046](decisions/0046-the-setup-is-one-card.md)) | Wouter found the setup odd: pressed to the left, two titles, two ways back and loose choices | More to download for who opens it, and one more question | Wouter |
| D26 | 2027-01-01 | The greeting is the title of Home, the clock and Now stand at the left of a wide screen, Now has signs, every tile is the same card, and a phone has two rooms beside each other ([0049](decisions/0049-the-new-form-of-home.md)). It replaces the form in D24 | Shorter on a phone, and closer to what Wouter knows | The title is not the name of the page any more, and two of the tiles do nothing yet | Wouter |
| D25 | 2027-01-01 | Helpers, scripts, scenes, buttons, numbers and choices that somebody chose are lines with the control at the right, in a room and straight above the floors on Home. A choice is a native select, the one exception to "a native select is not used" ([0048](decisions/0048-the-form-of-the-controls.md)) | A line is the smallest form that still has the name, and a list can have 200 options | What a person operates is a card elsewhere, and a select hides its options | Wouter that they come ([0047](decisions/0047-the-modules-of-phase-3.md)); the form a vote, three times 2-1 |
| D24 | 2026-12-31 | On top of Home can stand a greeting, a summary and a list of what is going on, each off until somebody turns it on ([0045](decisions/0045-the-block-on-top-of-home.md)). It replaces "no fixed row above the floors" of [0018](decisions/0018-form-of-home-and-room.md) for a home that wants it | Wouter wants to see at a glance what goes on, and rows in one card are what the pages already have | It is tall: the rooms move down on a phone | Wouter that it comes; its form a vote, 3-0; tiles without a page and rows with a condition: the product owner |
| D23 | 2026-12-31 | The setup starts with what is easy for the person, then the language, then the house and what opens a door. Home does not say that something is hidden. With "Words next to signs" every word stands next to its own sign, on lines under the name ([0042](decisions/0042-order-of-the-setup-and-words-next-to-signs.md)) | Every next question is shown the way that this person reads best, and loose words on a tile were ugly | The question that protects the house comes last. So the house counts as set up only after it | Wouter; the form by the phase owner |
| D22 | 2026-12-30 | A hidden lamp does not count on the room tile, an open door that is marked as inside shows nothing there, the setup does not ask about colours that are hard to tell apart, and its words stay ([0041](decisions/0041-choices-after-step-3.md)) | What somebody hid or marked is tidied everywhere, and every state has a sign or a word | A hidden lamp that is on is not seen on Home. No state may be told by colour alone, else the third choice falls | Wouter |
| D21 | 2026-12-30 | The five ready-made schemes and their names stay (Ember, Harbour, Paper, Meadow, Blossom), the pink of Blossom and of the pastel background is more purple, and the colour picker is our own ([0038](decisions/0038-our-own-colour-picker.md)) | The old pink had the hue of the alarm red, and the picker of the browser was ugly and different on every device | A picker of our own is more code to keep | Wouter; the form by the phase owner |
| D20 | 2026-12-30 | An open door gives the label "Open" and no ring, a cover without a class keeps warning, and a hidden sensor without a class that is unavailable is not on the room tile ([0028](decisions/0028-choices-at-the-gate-of-phase-1.md)) | The ring means only that a room is in use, and what somebody put away must not ask for attention for good | A hidden smoke detector without a class can stop without a word on its tile; the Security page still says it | Wouter |
| D19 | 2026-12-30 | A light group does not count when all its lamps count already, a state is stronger than the kind of thing, and a room without a lamp says no "Off" ([0027](decisions/0027-lamps-states-and-rooms-without-a-lamp.md)) | Two lamps were three, "Measurement" was louder than "Running", and nothing was off | A tile without a word can look unfinished; a group with a lamp elsewhere still counts | Wouter agreed to the repair; the form by the phase owner |
| D18 | 2026-12-29 | The Security page, the room tile and the rows judge what watches over the house by one rule, and on old data every tile without a warning is quiet ([0026](decisions/0026-one-rule-for-what-watches.md)) | Broken glass was a grey row and its room said "Off" | More rooms speak: an unlocked lock, and a blind without a class that is open | Product owner, after the check of Fable |
| D17 | 2026-12-29 | The new look: the navigation at the bottom of every screen, compact lamp cards whose value is the switch, thick sliders, rows, two columns, and a ring around a room in use ([0025](decisions/0025-the-new-look.md)) | Wouter compared pictures and chose it: more of a room fits on one screen | A value that switches is less obvious than a button, and a forgotten lamp also makes the ring say "in use" | Wouter |
| D16 | 2026-12-29 | A focus inside a page keeps its order, and a press does nothing for 0.8 seconds after cards changed places ([0024](decisions/0024-focus-and-presses-when-cards-move.md)) | A screen reader must not lose its place, and a finger must not operate the wrong thing | On a tablet that keeps the focus of a tap, the order waits until the page is opened again | Product owner, after the review of Fable |
| D15 | 2026-12-29 | Floors share a row when they fit, glass break and vibration sensors are on the Security page, and every door and window counts as an outside one until phase 2 ([0023](decisions/0023-floors-and-more-sensors.md)) | A wide screen left much space empty; nothing that watches may be missing | A vibration sensor on a washing machine asks for attention without need | Wouter |
| D14 | 2026-12-29 | A room page and the Security page put their things in order again after five minutes without a touch ([0021](decisions/0021-order-on-a-page-left-open.md)) | A tablet on a wall never closes its page, and a heading must be true | A person who only looks can see a card move | Vote 3-0 |
| D13 | 2026-12-29 | A room tile shows the thermostat or the only sensor of the room when the area names none ([0020](decisions/0020-temperature-of-a-room.md)) | A good dashboard without settings | A single sensor can be the wrong one | Vote 2-1 |
| D12 | 2026-12-29 | The home has one quiet line, only when something needs attention, and the floors below each other. A room page has sections with headings below each other ([0018](decisions/0018-form-of-home-and-room.md)) | Rooms first, silence when nothing is wrong, and sections that stay where they are | A desktop stays half empty | Vote 3-0, twice |
| D11 | 2026-12-29 | Thermostat and media cards have a wide form: two grid columns where the grid has two, head at the left and controls at the right, modes and presets as wrapping segments. The grid measures itself; no dense packing; one controller (`wide.ts`) with a threshold in em; no native select (decision 0017) | Every mode is visible in one tap with its full name; the segments we already had; the free width is used; at 188 px a select cut "Heat or cool" to "Heat" | Variant A (a compact single column with selects) is smaller, stays inside the card and does not touch the shared grid that every page must then set up | Vote 3-0 |
| D10 | 2026-12-29 | Stopping a garage door or a gate that moves works with one tap. Opening and closing keep the confirmation, and so does a second stop of the same movement | A second counts when something moves | An opener with one button could start again when its state is wrong | Wouter (decision 0016) |
| D9 | 2026-12-29 | The screen type follows the width of the panel element, with a band of 32 px around a border, and a person can override it for one device in `localStorage` key `snugboard.screen`, the one use of browser storage (0039 added a second key). The demo takes it from the address and stores nothing | Home Assistant's sidebar takes room; a scroll bar must not make the layout flip; an old wall tablet may need `tablet` on a screen that reports otherwise | Browser storage is a new place for hostile input and a new rule in the lint | Placeholder, Wouter decides (contract 1.8) |
| D8 | 2026-12-28 | Roller shutters (`shutter`) move without a confirmation. Garage doors, gates, doors, windows, locks and a cover without a class or state keep theirs | Wouter chose it after the demo | A shutter can cover a window or a door | Wouter, 2026-12-28 |
| D7 | 2026-12-28 | A tap on a room tile opens the room page. The tile is a container with two sibling controls: the main control, and a lamp button (at least 44 by 44 px) that switches only lights. Locks, covers and alarm panels stay display only. Replaces D6 | Wouter chose it after seeing the demo: looking is always allowed, switching is a separate act | A second control per tile is one more thing to tab through | Wouter, 2026-12-28 |
| D6 | 2026-12-28 | A tile switches only lights with one tap; locks, covers and alarm panels are shown, never operated. Replaced by D7 | Those need a deliberate step (home source rule) | A person may expect to tap a cover | Placeholder, Wouter decides |
| D5 | 2026-12-28 | Every contrast pair must pass with a margin of 0.05 over WCAG | A scanner read 4.49 for a pair that we computed as 4.51 | A few colours move a little further from the reference | Lead of 0.6, Wouter decides |
| D4 | 2026-12-28 | A colour that fails WCAG AA is shifted by the smallest lightness step that passes; surfaces never move | Accessibility from day one, and the look stays | A shifted colour differs a little from the reference | Wouter (decision 0003) |
| D3 | 2026-12-28 | Browser floor Chrome 67 and Safari 15.4 | Old wall tablets are a target | It limits every card for years | Vote 2-1 (decision 0008) |
| D2 | 2026-12-28 | Icons are Google's Material Symbols, only the paths we use | One license for the whole set | Names differ from mdi, so a mapping is needed | Vote 3-0 (decision 0007) |
| D1 | 2026-12-28 | Four themes: Black (default), Grey, White, Pastel | Wouter's choice | none recorded | Wouter (decision 0003) |
