# 0048: The form of the controls

- **Date:** 2027-01-01
- **Status:** accepted, easy to undo: nothing shows until somebody chooses it
- **Decided by:** a vote of three, three times 2-1
- **Belongs to:** [0047](0047-the-modules-of-phase-3.md), [contract 3.3a](../contracts/3.3a-controls.md)

## Question

1. Where does the row of controls on Home stand?
2. Which form does a control have on the page of a room?
3. And which form on Home?

## Options

1. **A:** straight above the floors, under the block, with its own heading. **B:** under the floors, at the end of Home. **C:** inside the block, between the tiles and "Now".
2. **A:** everything is a line, with the control at the right and a native select for a list. **B:** lines for on, off and press; a number and a choice are cards, as the thermostat, with the options as a group of buttons. **C:** a tile with a large icon that is one button; a number and a choice open a dialog.
3. **A:** the same lines as in a room, in two columns where they fit. **B:** compact buttons next to each other, with numbers and choices as lines under them.

## Votes

| Voter | Angle | 1 | 2 | 3 | Reason | Strongest argument against |
|---|---|---|---|---|---|---|
| 1 | Consistency with the guide | A | B | A | Optional parts of Home already stand there, rows in one card are what the pages have, and a number fits the stepper of the thermostat | The contract allows 200 options, and a group of buttons that long cannot be used |
| 2 | Use and readability | A | A | B | Who chose these wants them without scrolling past every floor. Name left and control right reads aloud in one order. Two buttons next to each other take half the height | The same control looks different on Home and in a room, and a stray tap anywhere on the button switches |
| 3 | Technique and upkeep | B | A | A | One card with one form for both places. Under the floors a file that comes late moves no rooms | By the guide a native select is not used, and under the floors somebody scrolls past every room |

## Result

1A, 2A and 3A.

## What the losing side brought in

- **1B:** a file that arrives late moves the rooms. So the page keeps one row of room per control before the file is there.
- **2B:** the guide says that a native select is not used. This is an exception, written in the [design guide](../design-guide.md): a helper can have 200 options, and segments for those would fill the page. The select goes under the name when it does not fit, and shows again what Home Assistant reports after a refusal.
- **3B:** six lines are about 290 px on a phone, and small buttons half of that. It is the person who chooses how many there are.

## Addition of 2027-01-01, by the product owner

A choice with at most eight options is not the list of the browser but our own: the rows with a round mark that the setup has since [0046](0046-the-setup-is-one-card.md). They stand under the line, and only after a press on the closed field, so a line stays one line. That part was chosen by the owner of phase 3: rows that are always open make a choice of five options as high as five other controls. The native list stays for longer choices, with the closed field in our form.

## To undo

The place is the order in `modules/block.ts`. The form is `cards/items/control-card.ts`, one file. `OWN_ROWS` in that file is the number of options that our own rows take; 0 gives every choice the list of the browser.
