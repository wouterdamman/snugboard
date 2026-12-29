# 0017: The thermostat and the media card in a narrow grid

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** a vote of three, 3-0

## Question

At a card width of about 190 px the thermostat and the media card were tall and narrow, with every button on its own row. How do they get shorter without losing the look of the room tile?

## Options

1. **A, compact single column:** the card stays one column. Minus, value and plus on one row, icon buttons in one row, modes and presets as a native select. Heights at 820 px: 424 px (thermostat row) and 400 px (media row), against 836 px and 556 px before.
2. **B, wide card:** a card with many controls takes two grid columns where the grid has them: head at the left, controls at the right, modes and presets as segments that wrap. Heights at 820 px: 374 px and 272 px.
3. **C, main control first:** only the target and play or pause show, a "More" button (`aria-expanded`) opens the rest. Heights at 820 px: 356 px and 344 px closed, 468 px and 400 px open.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Consistency and readability | B | Every mode is visible in one tap with its full name | The grid is no longer made of equal columns |
| 2 | Technique and upkeep | B | It keeps the segments we already had and uses the free width | A is smaller and stays inside the card |
| 3 | Use and conventions | B | A native select showed "Heat or cool" as "Heat", which is another real mode | Every page that has the grid must set the span |

## Result

B, 3-0.

## Reason

Every mode is visible in one tap with its full name. The segments we already had are kept. The free width is used. A native select showed "Verwarmen of koelen" as "Verwarmen", which is another real mode.

The losing argument: A is smaller, stays inside the card, and does not touch the shared grid that every page must then set up. B accepts that cost, and the conditions below keep it small.

Conditions of the voters, all part of this decision:

1. The span follows the real width of the grid, not the window. The grid measures itself and spans only when two columns really fit; a one-column grid never gets a second column or scrolls sideways; no jump at the first paint.
2. No `grid-auto-flow: dense`. Holes are accepted: the order on the screen is the focus order.
3. One shared controller for the wide form, one shared threshold, a fallback for a missing `ResizeObserver` like the room tile, and no call newer than the browser floor (`toggleAttribute` is Chrome 69).
4. The narrow form uses the same wrapping segments: as wide as their words, never one per row where two fit, never a word broken. No native select. Icon buttons in one row.
5. The threshold is in em of the text size: at 200 % text the card is in its narrow form and nothing overlaps.
6. Mute and turn off keep their names and stay apart; muted shows by `aria-pressed` and a visible difference, not by the icon alone.
7. The stepper is one row in the narrow form too.

The other cards with short buttons (vacuum, alarm panel, cover, lock, lamp) get the wrapping segments from the shared styles, without a rewrite. Which kinds take two columns is decided in one place, `spanOf`: the thermostat and the media player.
