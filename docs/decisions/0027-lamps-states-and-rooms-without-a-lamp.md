# 0027: What counts as a lamp, the state of other things, and a room without a lamp

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** Wouter agreed to repair the three faults. The product owner set the wanted result, the phase owner chose the form. No vote: they are faults
- **Adds to:** [0013](0013-look-tap-and-shutters.md) and [0025](0025-the-new-look.md), which stay as they are

## What was wrong

- Two lamps and a light group of those two lamps were three lamps: "3 on" on the tile and "3 of 3 on" on the Lamps page.
- A device without a kind of its own said what it is in bold ("Measurement") and what it does ("Running, 42 min left") small and grey.
- A room without any lamp said "Off", with a lamp. Nothing is off there.

## Decision

### Lamps

A light group is not counted, and not called when a room is switched, **when every lamp below it counts already in the same list**. Otherwise it stays, and stands in for the lamp that would be missing. `countedLights` in `data/groups.ts` is the one place.

| The group has | Then |
|---|---|
| only lamps that count in this room | it is left out |
| a lamp that is hidden, in another room or in no room | it stays |
| an id that Home Assistant does not have (disabled or removed) | that id is ignored: nothing can switch it |
| no lamp that we know, or something that is no light | it stays |
| groups inside it | they are followed to their lamps; a circle ends |
| the same hidden lamps as another group | one of the two stays, the smallest first |
| more than 1,000 ids in all | it stays: one walk looks at no more |
| only itself in the room | it stays and stands in |

A lamp that is unavailable still counts itself, so it does not keep its group. The rule for the group of a lamp bridge did not change. The group keeps its own card everywhere.

### The state of other things

The state is the strong word and our word for the kind the small one, for everything that the fallback card draws. A number with its unit was already strong. A text of a device stays hostile input: cleaned, at most 40 characters, text only. It wraps, and only a word that is wider than the row is broken.

### A room without a lamp

Its tile has no word and no lamp in the corner. The rest stands where it always stands, so tiles stay in line. A screen reader hears the name of the room and the temperature. "Empty", "Not known", "Open", "Check sensor" and "Alarm" keep their word there. An unavailable lamp is still a lamp.

## Other forms that were looked at for the tile

- **"No lamps":** true, but it is a fact about the house and not about now, on every such tile, every day.
- **"Fine" or "Closed":** it says more than we know.

## The arguments against

- A group with one lamp in another room still counts as a lamp, so such a room can say one too many. Leaving it out would take that lamp away from the switch of the room.
- A tile without a word can look unfinished next to the others, and it is not said that nothing is wrong. The line on top of the home says what needs attention.
