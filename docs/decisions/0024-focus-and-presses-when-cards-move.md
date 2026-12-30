# 0024: The focus and a press when cards change places

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** the product owner, after the review of phase 1 by Fable. No vote: both points repair a fault
- **Extended by:** [contract 2.3a](../contracts/2.3a-edit-base.md), section 4: the same on Home, Lamps and Climate, and the focus goes along with a thing that moves. [0039](0039-the-last-look-on-the-device.md): also when the size of the text arrives late
- **Adds to:** [0021](0021-order-on-a-page-left-open.md), which stays as it is apart from the point about the focus

## What was wrong

- The new order after five minutes took the focus away from somebody who had not used a key. A screen reader on a touch screen, a switch and voice control move the focus without a key that the page sees.
- After a new order another control can stand under the finger. In the review "Turn on" of a lamp and "Close" of a garage door swapped places. A lamp asks no confirmation.

## Decision

1. **While a control inside the page has the focus, the order stays,** however the focus came there.
2. **When cards changed places, the page takes no press for 0.8 seconds.** That is as long as the confirmation of a lock waits. It holds for every reason to move: the quiet order, an alarm, and a thing that came or went. The focus, the keyboard and scrolling go on.

Both are in `QuietOrder` in `frontend/src/pages/quiet-order.ts`.

## The other way that was looked at

Putting the focus back on the same thing after the move. A card that moves to another section is made again and is drawn only when it is on the screen, so there is not always something to give the focus to. And a screen reader would jump to another place without a reason.

## The argument against

Some browsers leave the focus on a button after a tap. On a tablet on the wall the order then stays until somebody opens a page or touches something else. The line at the top of the page and the mark on the card still tell the truth, and an alarm still moves at once.
