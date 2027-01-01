# 0053: One form for a row that operates something

- **Date:** 2027-01-01
- **Status:** accepted
- **Decided by:** the product owner, after looking at the demo
- **Belongs to:** [0048](0048-the-form-of-the-controls.md), [contract 3.3a](../contracts/3.3a-controls.md)

## Question

The rows of the controls had different heights, controls that nearly touched the lines, four kinds of borders and an on and off that looked like a small button. How do they become as even as the rest?

## Result

Every row that operates something has the same form, on Home and in a room:

1. 60 px high, with at least 8 px between a control and the line above and below it.
2. At the left a sign in the soft square of Now: what the icon in Home Assistant says when we have the same one, else the kind of thing. Grey while it is off, the accent when it is on or running.
3. On and off is the switch of the gear menu and the setup. The word is for a screen reader, and for the eye with "Words next to signs". It is never told by colour alone: the knob stands at the other side.
4. Scene, script and button have one word on a button of one width.
5. A number is one shape of three equal parts: lower, the value with its unit, higher. Press the value to type one.
6. A choice is the value with an arrow. Nothing has a dark border of its own.
7. Every control ends at the same edge. On a wide screen a last row that is alone takes the whole line.

The plugs of a room stand in the same list, so they have the same row. A lamp that cannot be dimmed keeps its value as a button, like the lamps with a card next to it.

## Reason

Unevenness is what people see first. One form is also less code to keep: the sign is one style with Now (`design/row-styles.ts`), and the switch one with the gear menu and the setup.

The best argument against: a number has no border any more that says "type here". The value between the two buttons and its unit say what it is, and its name says so to a screen reader.

## What it costs

The other pages became 3.4 kB larger, and the card of a control 3.5 kB. [0054](0054-compressed-files.md) takes off much more.
