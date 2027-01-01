# 0051: The form of the TV remote

- **Date:** 2027-01-01
- **Status:** accepted, easy to undo: nothing shows until somebody chooses a TV
- **Decided by:** a vote of three, twice 2-1
- **Belongs to:** [0047](0047-the-modules-of-phase-3.md), [contract 3.3b](../contracts/3.3b-remote.md)

## Question

1. Where does the remote open?
2. Where are the volume keys?

## Options

1. **A:** a page of its own, from a button on the card of the TV. **B:** a dialog over the room, from the bottom on a phone. **C:** it unfolds in the card of the TV.
2. **A:** in a column at the right of the arrows, with back and home in a column at the left, about 260 px high. **B:** in rows under the arrows, with larger keys, about 400 px high.

## Votes

| Voter | Angle | 1 | 2 | Reason | Strongest argument against |
|---|---|---|---|---|---|
| 1 | Consistency with the guide | A | B | A page has one title, one notice and a way back that exist already. Minus, mute and plus in a row are like the stepper | A new address is checked as hostile input. Rows may need scrolling on a phone |
| 2 | Use and readability | A | A | It stays where it is while somebody looks at the TV, and a tablet can stay on it. Columns are as on a real remote: the keys are found by position | Dimming a lamp during a film takes more taps. The keys are smaller and closer to each other |
| 3 | Technique and upkeep | B | A | A dialog needs nothing in the first load. 260 px fits without scrolling, and scrolling cancels a held key | No bookmark, and back on a phone leaves the room. Five columns are tight at 390 px |

## Result

1A and 2A.

## What the losing side brought in

- **1B:** the address costs bytes in the first load. It has to fit in the limits as they are.
- **2B:** five columns of 64 px do not fit a phone of 320 px. So the keys share the width, never less than 44 px, with a wider space between the columns and the arrows.
- From voter 2: the order of focus is arrows, then back and home, then volume, or column by column as somebody sees them. Column by column was chosen: what a person sees and hears is then one order.

## To undo

The page is `pages/remote-page.ts`, a file of its own. The place is the address `/remote/<id>` in `app/address.ts` and the button in `cards/items/media-card.ts`.
