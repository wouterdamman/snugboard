# 0042: The setup starts with the person, and words stand next to their own sign

- **Date:** 2026-12-31
- **Status:** accepted
- **Decided by:** Wouter, after he looked at the demo. Passed on by the product owner. No vote. The form: the phase owner
- **Replaces:** the order of the questions in [0041](0041-choices-after-step-3.md), and in [0040](0040-how-we-know-that-the-setup-was-done.md) the moment at which the house is set up

## What Wouter chose

1. **The order of the setup is: what is easy for you, your language, and then the rest.** The first question changes how everything after it looks, so each next question is shown the way that this person reads best. The language is a question of its own, for now with English and Dutch.
2. **Home does not say that something is hidden.** It shows only in the pencil, with "Show".
3. **A word stands next to its own sign**, not loose on the tile. He found the old form ugly.

## The form

**The setup ([2.2](../contracts/2.2-setup.md))**

- A person gets two questions. An administrator gets two more: how the house starts, and what opens a door.
- The last one is left out in a home without a switch, button, script, automation or scene. It stays under Security.
- `setup_done` of the house is stored after its last question, not after the first. Who stops halfway is asked about the house again, and keeps the answers.
- "Not now" of an administrator still skips the house too. The invitation says that the questions are about the house and what opens a door, so it is not in silence.
- The language that a person sees is chosen beforehand, and Next keeps it. Skip keeps nothing.
- For the house "As in each person's profile" is chosen beforehand, and not the language of the administrator. Somebody with another language in Home Assistant keeps it.

**The room tile ([2.3b](../contracts/2.3b-gear-menu.md))**

- With "Words next to signs" each sign stands with its word on lines under the name: Playing, In use, the lamp, Humidity. The lamp is there when a warning has its place in the corner, and it stays a button of its own. What does not fit goes to the next line, in that order. Nothing is cut.
- The name keeps its own line and the same place on every tile.
- Without the setting the tile is as it was.

## The arguments against

- The question about doors protects the house and comes last, when somebody can be tired of questions. That is why the house counts as set up only after it.
- Somebody who hid a lamp or a room and forgot it finds nothing on Home that says so.
- A tile with words is higher.

## To undo

The order is one list in `setup` of `edit/editor.ts`. The words are one class, `worded`, in `cards/room-tile.ts`.
