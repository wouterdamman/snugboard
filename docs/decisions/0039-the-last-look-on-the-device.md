# 0039: The device remembers the last look of a person

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** the product owner, after the check of step 2 by Fable. No vote: it repairs a fault
- **Adds to:** [0024](0024-focus-and-presses-when-cards-move.md) and [0031](0031-how-the-panel-gets-settings.md)

## What was wrong

A person's own look came with the first answer, just after the first draw. With a larger text of their own the page then grew under the finger, and a press opened another room than the one that was meant. The colours could also flash.

## Decision

1. **The browser remembers the last look of a person**, so the first draw is right. It is one key in `localStorage`, `snugboard.look`, with the id of the user and only the choices of the look: background, colour, size of the text, contrast, words next to signs and less movement. No rooms, no names, no safety settings.
2. **It is for that person only.** Another person on the same device gets the look of the house for the first draw, and then takes the place in the storage. There is never more than one.
3. **It is read as hostile input**, through the same check as an answer. Anything strange is as if nothing was there.
4. **It goes when there is no own look any more**, for example after "Start again". When the browser refuses storage, nothing is remembered and nothing is said.
5. **The answer of Home Assistant always wins.** What is remembered only fills the time before it.
6. **When the size of the text or a choice that changes the size of things arrives late, the page takes no press for 0.8 seconds**, as in 0024. This is for the first time on a device, and for a change on another screen.

## Other options

- **Only the pause of 0.8 seconds.** No storage, but the page would still jump and flash at every opening, and the first press of the day would do nothing.
- **Wait with the first draw until the answer is there.** Nothing jumps, but every opening is slower, and a slow answer gives an empty page. 0031 chose against that.
- **Put the look of every person in the registration of the panel.** Every user could then read who uses large text (T51).

## Arguments against

- Choices that make the page easier to read are now also in the browser. Who can open that browser with its tools can read them, as they can see the page itself. On a shared tablet they stay after logging out, until another person opens Snugboard there or the person starts again.
- It costs about 0.2 kB in the first load. That limit went from 79.0 to 79.3 kB.

In 0031 we did not remember the order of rooms in the browser, because the ids of rooms would stay on a shared tablet. That stays so.

## To undo

Remove `readOwnLook` and `keepOwnLook` from `layout/device-store.ts` and their two uses in `home/ha/ask-settings.ts`. The pause stays useful without them.
