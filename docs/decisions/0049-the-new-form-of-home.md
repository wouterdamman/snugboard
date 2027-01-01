# 0049: The new form of Home

- **Date:** 2027-01-01
- **Status:** accepted
- **Decided by:** Wouter, from a sketch by the product owner. No vote. Passed on by the product owner. What the sketch left open was filled in by the owner of phase 3, see "Filled in"
- **Replaces:** the form of the block in [0045](0045-the-block-on-top-of-home.md), choices 2 (the title) and 3 (Now as rows in one card, on a phone), and "a tile that opens nothing has no card" in it. What the modules know, and when a row shows, stays as it is

## Question

Wouter wanted the block on top of Home nicer, shorter on a phone, and closer to the form that he knows. He saw a sketch for a phone, a tablet and a wide screen, and chose "build it like this". He also chose two rooms beside each other on a phone, for every home.

## Result

- **The greeting is the title** in the place of "Home". A screen reader hears "Home: Good morning", and the page keeps one heading.
- **A phone:** the title, one line with the weather, the date and a small clock, the line of what needs attention, four small tiles in one row, Now as small cards in two columns, and the rooms two beside each other.
- **From 900 px:** two columns. Left a large clock, the date, the weather and Now in one card. Right the tiles and the rooms.
- **Every tile is the same card**, also one that opens nothing yet.
- **Now has signs.** A sign follows from the thing, and a person can choose one from a short list.

The details are in [contract 3.2](../contracts/3.2-modules.md), section 3a, and in the [design guide](../design-guide.md#pages).

## Filled in

| What the sketch left open | What was built | Why |
|---|---|---|
| The sketch says "Veilig" on the tile for security | The word of the page, "Security" ("Beveiliging"), and under it "1 open", "Look: 3", "0 open" or "No alarm" | Snugboard never says that a house is safe. The word of the page fits on a phone of 390 px |
| The temperature on the tile for climate | The one temperature, or the coldest and the warmest ("18–22°") | An average is a number that nothing in the house measured |
| Without the greeting or without Now | One column, as on a tablet | A column with only a clock is a hole |
| Nothing goes on, in two columns | The words "Nothing is going on now" in its place | The columns follow the settings, so the rooms do not jump when the washing is done |
| An alarm | It stands straight under the title, above the date and the clock | The product owner asked for it |
| A name with a word that does not fit in half a phone | All rooms get a row of their own | No word breaks, and the tiles stay equal |

## The argument against

- The title changes during the day, and only a screen reader still hears "Home". The navigation at the bottom says where somebody is.
- A tile that looks like a button and does nothing can disappoint. It is not a button for a keyboard or a screen reader, and both pages come later in this phase.
- In half the width of a phone a room with a temperature, a warning, the humidity and a lamp needs a third line, so its row is a little higher.

## To undo

Turn the modules off. Two rooms beside each other on a phone: `phoneStyles` in `frontend/src/design/home-styles.ts`.
