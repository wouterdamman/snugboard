# 0018: The form of the home and the room page

- **Date:** 2026-12-29
- **Status:** accepted, easy to undo
- **Decided by:** a vote, twice 3-0

## Question

The pages show the approved room tile and cards without any setting ([contract 1.9](../contracts/1.9-pages.md)). How is the home built up, and how is a room page? Everybody sees this first.

## Options

All variants were built in the demo house and in a house of 60 rooms, with pictures at 390, 820 and 1440 px.

Home:

1. **A:** one quiet line on top that is only there when something needs attention, then the floors below each other.
2. **B:** a row of three summary tiles that is always there (lamps on, temperatures, security), then the floors.
3. **C:** the line of A, with the floors next to each other where the screen is wide enough.

Room page:

1. **A:** one grid without headings, in order of importance.
2. **B:** sections with headings (Needs attention, Lamps, Climate and so on) below each other.
3. **C:** the sections of B, with doors, devices and measurements in a second column on a desktop.

## Votes

| Voter | Angle | Home | Room | Reason | Strongest argument against |
|---|---|---|---|---|---|
| 1 | Consistency with the guide | A | B | The line speaks only when it must, and every floor keeps the same columns. Sections use the headings that the floors already have | Much of a desktop stays empty; a section with one card wastes space |
| 2 | Use and readability | A | B | The row of B repeats the navigation and pushes the rooms down on a phone. Headings can be scanned, also by a screen reader | A desktop stays half empty, and a long room needs more scrolling |
| 3 | Technique and upkeep | A | B | The order of the focus is the order on the screen. Floors and sections are steady units that people can reorder later | One grid shows a whole room on one desktop screen |

## Result

Home A, 3-0. Room page B, 3-0.

## Reason

The home says nothing when nothing is wrong, and the rooms come first. A section is a unit that stays where it is: a card that grows or is added moves only its own section. The losing side is right that a desktop shows less at once; C can still be added without changing the order.

Taken over from the voters: the names in the line stop at three with a number after them, an alarm has a row of its own, one open thing is named, a room with one section has no heading, sections are keyed by name so nothing in use is redrawn, and "things in no room" stands apart from the last floor. Not taken over: a reserved empty line above the floors. The rooms move down once when something starts to need attention.

## Note of 2026-12-30

The vote above stays as it was. Wouter wants a block at the top of Home after all, as an option: a greeting, summary tiles and a list of what is going on. It comes in [phase 3](../phases/phase-3.md) as modules, and a new decision then replaces the part about no fixed row above the floors: [0045](0045-the-block-on-top-of-home.md).
