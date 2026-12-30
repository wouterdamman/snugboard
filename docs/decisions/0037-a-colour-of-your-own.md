# 0037: A colour of your own, and orange for what needs a look

- **Date:** 2026-12-30
- **Status:** accepted
- **Decided by:** the phase owner, inside the choice of Wouter for one colour of your own ([0032](0032-choices-before-the-pencil.md)). The schemes and their names are placeholders for Wouter

## Context

A person can choose one accent colour. Until now the accent said two things: something is on, and something needs a look. With another accent, for example blue, a warning would turn blue too. And a person can choose a colour that nobody can read.

## Decision

- **What needs a look has its own colour**, orange in every theme. The accent only says that something is on. Red says alarm.
- **Snugboard corrects a colour as little as possible.** It keeps the hue and makes the colour lighter or darker until it can be read.
- **Red cannot be chosen in the menu.** It says why. In the actions for agents it is allowed: no state is told by colour alone.
- **A ready-made scheme is a background with a colour**, filled in together. It is not stored as a scheme, so both can change after it, and a scheme can change or go without a migration.

This changes one thing for who chooses nothing: in the pastel theme a warning is now orange. It was the pink of that theme.

## Other options

- **Only ready-made schemes.** Always good looking, but Wouter chose a colour of your own next to them.
- **Refuse a colour that cannot be read.** Honest, but a person then has to find out which colour is good, and it differs per background.
- **Store the name of the scheme.** Then a scheme that we improve also improves for who chose it. But a person's page would change by itself after an update.

## Arguments against

- The colour on the screen can differ a little from the one that was picked. The menu shows the result at once.
- With orange as accent, which is the default, "on" and "needs a look" have the same colour, as before. The word and the sign tell them apart.

## To undo

Give `attention` the value of `accent` per theme in `design/colors.ts`, and remove `edit/near-alarm.ts` from the menu.
