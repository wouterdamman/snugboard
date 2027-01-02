# 0060: The wall tablet at rest

- **Date:** 2027-01-02
- **Status:** accepted
- **Decided by:** Wouter, from a sketch

## Question

What does a wall tablet show while nobody uses it?

## Result

1. By day a clock, the date, the weather and the temperature inside. Under that what needs attention, such as an open window.
2. At night only the time, in dark red.
3. A tap goes to Home.
4. An alarm, such as smoke, always comes at once and large.

How it works is in [contract 3.3e](../contracts/3.3e-rest.md).

## No ring around the button

This part is a choice of the product owner of 2027-01-02, and Fable judges it. The screen is one button, and it has the focus. It shows no ring of focus, which every other button of Snugboard has:

- The ring tells which of several things a key will press. Here there is only one, as large as the screen, and every key presses it.
- The browser draws it also when nobody touched a key. It would stand still on a wall for weeks, and burn in.

The button has a name for a screen reader ("Back to Home", "Go to Security"), also in the forced colours of a system. Against it: the requirement (WCAG 2.4.7) asks for a focus that can be seen, and has no exception for one button that fills the screen.

## The argument against

At night nobody sees that a window is open. And a clock on a wall looks as if all is well, so the connection has to show too.

## To undo

Turn it off on that device.
