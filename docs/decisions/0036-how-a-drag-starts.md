# 0036: A finger rests for a moment before it drags

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** the phase owner. The product owner asked for a choice, on one condition: a normal swipe always scrolls

## Context

While somebody changes the home, a finger on a room can mean two things: scroll the page, or drag the room.

## Decision

- A finger that rests on a room for 250 ms picks it up. A finger that moves more than 10 px before that scrolls.
- A mouse and a pen drag at once, after 4 px. They have no swipe.
- Every room also has arrows, always on the screen. So nobody has to find out or be able to do this.

250 ms is shorter than the 500 ms after which a browser opens a menu, and longer than the start of a swipe.

## Other options

- **A handle on each tile that drags at once.** No waiting. But it is one more small thing on every tile, and a swipe that happens to start on it moves a room.
- **No scrolling on a tile while editing.** The tiles fill the screen of a phone, so there would be almost no place to scroll.

## Arguments against

- A person has to know it. The bar says it in one line as soon as the editing starts.

## To undo

Change `HOLD_MS` in `edit/drag.ts`, or put the drag on a handle there.
