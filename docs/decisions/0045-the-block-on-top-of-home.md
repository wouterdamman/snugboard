# 0045: The block on top of Home

- **Date:** 2026-12-31
- **Status:** accepted, easy to undo: every part is off until somebody turns it on
- **Decided by:** Wouter decided that the block comes (2026-12-30). Its form: a vote, four times 3-0. After the vote the product owner changed the first and the fourth choice, see "Changed after the vote"
- **Replaces:** the part of [0018](0018-form-of-home-and-room.md) about no fixed row above the floors, for a home that turns a module on

## Question

Wouter wants a greeting, summary tiles and a list of what is going on, as modules. Four things were open.

## Options

1. **A tile whose page does not exist.** A: leave it out. B: a simple page for media; energy comes when it has a page. C: a tile that says something and cannot be pressed.
2. **The title "Home" and the greeting.** A: the greeting takes the place of the title. B: it stands under it.
3. **The form of "Now".** A: rows in one card, name left and state right, six of them and then "more". B: small pills next to each other. C: tiles like the rooms.
4. **Sensors with words of their own**, such as an appliance that says `run`. A: every state but a few counts. B: they cannot take part. C: a person says which words count.

## Votes

| Voter | Angle | 1 | 2 | 3 | 4 | Reason | Strongest argument against |
|---|---|---|---|---|---|---|---|
| 1 | Consistency with the guide | B | B | A | C | Every page keeps its title in the same place, and rows in one card are what the pages already have | Two headings under each other cost about 40 px on a phone |
| 2 | Use and readability | B | B | A | C | A name and a state on one line can be scanned and read aloud in order | Rows are the tallest form: four things are about 190 px, and the rooms move down |
| 3 | Technique and upkeep | B | B | A | C | Everything stays in the file of the module. Nothing is guessed from a word that a device made up | Choosing words is most of the code for the settings, and a word that a device changes stops counting in silence |

## Changed after the vote

The product owner gave these requirements when the vote was over. They go before it.

1. **No media page now.** Option 1C instead of 1B. The tiles for media and energy say something and do not look like something to press. Climate and security open their page.
2. **A row has a condition.** Many homes have a sensor that always holds a text, so "it has a state" is not "it is going on". A row now has: when it shows (is, is not, above, below), what it says (a title of its own, and the state of another entity), and what a tap opens (a fixed list). This goes further than 4C and keeps its core: a person says it.
3. **A row can be hidden per person**, and the house can mark a row as always shown. That is no safety function.
4. **A thing that does not report** is named in one quiet line under the list: "Not known now". The list never pretends that nothing goes on.

## Result

1C (by the product owner), 2B, 3A, and 4C with conditions. The details are in [contract 3.2](../contracts/3.2-modules.md).

## Reason

The rooms stay the heart of Home. Everything above them is off until somebody wants it, and says only what is known. The best argument of the losing side is the height: so a greeting is two or three lines, the tiles share a row, and "Now" is not there when nothing goes on.

## Placeholders, Wouter decides

- The words of the greeting and its hours: 0 to 6, 6 to 12, 12 to 18 and 18 to 24 o'clock.
- A clock of 24 hours in both languages.
- The tiles for media and energy without a tap, until there are such pages.
- Six rows before "more", and the words "Not known now".
- "Extras" as the name in the gear menu.

## To undo

Turn the modules off, or take `block()` out of `pages/home-page.ts`.
