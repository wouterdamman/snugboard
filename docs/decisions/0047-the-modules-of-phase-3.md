# 0047: The modules of phase 3, and their order

- **Date:** 2027-01-01
- **Status:** accepted
- **Decided by:** Wouter chose the modules, passed on by the product owner. No vote. The boundaries of the controls are from the product owner

## Question

Which modules does phase 3 build ([3.3](../phases/phase-3.md)), and in which order?

## Result

1. **Controls**: helpers, scenes, scripts, buttons, choices and numbers ([contract 3.3a](../contracts/3.3a-controls.md)).
2. **A remote for the TV.**
3. **A Media page** with groups of speakers and one button that pauses everything.
4. **A simple Energy page.**
5. **The wall tablet**: a clock while nobody uses it, dark at night, and back to Home by itself. The tablet takes part in the trial in his house from the first day, so this is ready before 3.4.

He also wants the block on top of Home ([0045](0045-the-block-on-top-of-home.md)) nicer, shorter on a phone and closer to the form that he knows. That design has a decision of its own.

**What this does not say:**

- The gate of phase 2 is not passed. Everything stays on the branch `phase-3` ([0044](0044-phase-3-starts-on-a-branch.md)).
- Nothing happens in his real house without a separate yes.

## The boundaries of the controls

- Only what a person chose is shown, and nothing because of its name.
- A script, scene, button or automation can open a door and nothing in Home Assistant says so. So those always ask first, until an administrator says for that one thing that it need not. That makes the house less safe, so it goes through the question for that, and no action, file or agent can write it.
- Fixed services with one entity as target, and at most one checked value.
- After a press the screen says what is true: sent, done, or not known.

## The argument against

Asking first for every scene is one tap too many for "film night". An administrator can take that away in a minute, and a garage that opens by a wrong tap cannot be taken back.

## To undo

Each module is off until somebody turns it on.
