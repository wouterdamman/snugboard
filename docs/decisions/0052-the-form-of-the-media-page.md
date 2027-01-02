# 0052: The form of the Media page

- **Date:** 2027-01-01
- **Status:** accepted, easy to undo: the module is off until somebody turns it on
- **Decided by:** a vote of three, twice 3-0
- **Belongs to:** [0047](0047-the-modules-of-phase-3.md)

## Question

1. How does somebody get to the Media page?
2. How does somebody change a group of speakers?

## Options

1. **A:** a fifth place in the bar while the module is on, and a sixth for Energy later. **B:** the tile Media of the Summary on Home, and a row in Now can open it. With the Summary off, Home shows that one tile. **C:** a place "More" in the bar.
2. **A:** under the card of a speaker a line with who plays along and a button "Change", which unfolds the speakers that can join as rows with a switch. **B:** one block on top of the page with a choice per speaker: alone, or with another one.

## Votes

| Voter | Angle | 1 | 2 | Reason | Strongest argument against |
|---|---|---|---|---|---|
| 1 | Consistency with the guide | B | A | The bar has four places on every screen. A tile that says "Playing" and opens nothing is unfinished. On or off is a row with a switch everywhere | A page without a fixed place. From another page it takes two taps |
| 2 | Use and readability | B | A | The bar stays large and steady; with six places a phone has 65 px for each. The change is where the music is | Slow when the phone rings. Who looks only in the bar may never find it |
| 3 | Technique and upkeep | B | A | The entry is in a file that Home has already. A switch is one call, and its place follows from what Home Assistant reports | The only way in depends on a file that can fail. Cards can move while somebody switches |

## Result

1B and 2A, and it holds for the Energy page too.

Conditions from the voters, taken over:

- The page draws only the group that Home Assistant reports, never one that it expects.
- The speakers stay in the order of the floors and rooms, also when a group changes, so the list stays under the finger and keeps the focus.
- Every speaker keeps its own card with its own volume. The line stands around the shared card, not inside it, so the card in a room stays the same.
- The speaker that leads has no switch in its own list. A speaker that plays something else or is in another group says so before it joins.

## To undo

The way in is the address `/media` and the tile. A place in the bar would be one line in `NAV` of `app/shell.ts`, and bytes in the first load.
