# 0028: Choices at the gate of phase 1: the ring, covers without a class and hidden sensors

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** Wouter, who answered three questions when he passed the gate of phase 1. Passed on by the product owner. No vote
- **Changes one part of:** [0026](0026-one-rule-for-what-watches.md): a hidden sensor without a class on the room tile. The rest of 0026 stays

## Questions and answers

1. **A room with an open door and no lamp on** keeps only the label "Open" and gets no ring. The ring has one meaning: the room is in use.
2. **A cover that is open and of which Home Assistant does not say what it is** keeps warning. It can be a garage door. In phase 2 a person can take it off the Security page.
3. **A hidden sensor without a class that no longer reports** does not make the room tile say "Check sensor" any more. The Security page still counts and shows it.

## What the third answer means exactly

| Binary sensor, unavailable | On the room tile | On the Security page |
|---|---|---|
| hidden, without a class | nothing | not reporting |
| not hidden, without a class, also when it is a diagnostic one | "Check sensor" | not reporting |
| of a class that watches (smoke, CO, gas, heat, water, door and so on), hidden or not | "Check sensor" | not reporting |

- `securityLevel` stays the one rule for how bad something is. `speaksOnTile` in `data/security.ts` is the one place of the exception.
- **A hidden sensor without any state still makes the tile speak.** The class is a part of the state, so without a state nobody can see whether it is a smoke detector. An unavailable sensor keeps its class when Home Assistant knows one (contract 1.2, section 5).
- A room with nothing but such a hidden sensor is "Empty".

## The arguments against

- A smoke detector for which Home Assistant knows no class, and that somebody hid, can stop without a word on the tile of its room. The Security page, its line on the home and the sign in the navigation still say it.
- A blind without a class warns all day while it is open, until it gets its class in Home Assistant or phase 2 lets a person take it off the page.

## A limit that belongs to 0027

One walk through a light group looks at 1,000 ids at most. A group that lists more than 1,000 members keeps only the first 1,000 of them, so a lamp after those is not looked at. When it is hidden or in another room, it can be missing from the count and from the switch of the room.
