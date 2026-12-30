# 0038: Our own colour picker, and a more purple Blossom

- **Date:** 2026-12-30
- **Status:** accepted, Wouter approved the picker on 2026-12-30
- **Decided by:** Wouter: the five schemes and their names stay, Blossom becomes more purple, and the picker of the browser goes. The form of the picker and the rule for red: the phase owner

## Context

A colour of your own ([0037](0037-a-colour-of-your-own.md)) was chosen with the picker of the browser. That one looks different on every device, opens a window of its own, and does not know our rule for red. The pink of Blossom had almost the same hue as the red of an alarm. The independent check of step 2 found that a colour close to red could still be chosen, for example `#ff0044` on black.

## Decision

- **The picker stands in the page**, under "Your own": ten ready colours, a slider for the colour, a slider for soft or strong, and a folded field for a code. Everything shows the colour as the background really gets it. When we change a chosen colour so that it can be read, a line says so.
- **There is no slider for light or dark.** Snugboard sets that itself, so that the colour can be read.
- **The slider starts after red and ends with it.** So the part that is refused is one block with stripes at the end, with a sentence under it, and nobody has to cross it. A refused colour is not used, the slider goes back, and the page says why.
- **The sliders are range inputs of the browser** with our own look. The keyboard and a screen reader work as everywhere, and the value is said in words, such as "Light blue, strong". A finger chooses when it moves sideways or is lifted. A finger that scrolls the page chooses nothing.
- **Red is everything within 21 degrees of it** on the colour circle, unless it is greyish or brown. It was 16. Snugboard keeps the hue when it makes a colour lighter or darker, so the rule for the chosen colour also holds for the drawn one. A test measures the colour that is drawn: nothing that is allowed comes closer than 20 (CIE76) to the alarm colour, on any background.
- **Blossom is `#b84f86`**, as is the accent of the pastel background: one value. It was `#c24f65`.
- **The edit mode went from 39 to 41 kB** for the picker. Since 2.2 the gear menu with the picker is a file of its own, 17 kB at most. The picker with its words is about 6.5 kB. A shorter table for the pictures of the schemes and shared styles gave back 3.1 kB. The first load did not grow.

## Other options

- **The picker of the browser.** It costs nothing and is known, but Wouter finds it ugly, and it cannot mark red.
- **A square with the colour and the light**, as in drawing programs. It needs two directions at once, which is hard with a keyboard, a screen reader and a finger on a page that scrolls. And we correct the light anyway.
- **Only ready colours.** The simplest, but Wouter chose a colour of your own.
- **A library.** More bytes, and code of somebody else.
- **Measure the distance to the alarm colour while a person chooses**, in place of a part of the circle. More exact, but it needs more code, and the marked part of the slider would change with every step of the other one.

## Arguments against

- On a light background yellow becomes the colour of olives. That is needed to see it. The ready colours show it before the choice.
- A few colours that nobody would take for an alarm, such as a deep salmon, are refused too.
- The edit mode has almost no room left in its limit. A next choice in the menu has to take something out first, or needs a new limit.

## To undo

The picker is `frontend/src/edit/color-picker.ts` and `tint.ts`; `accent` in `edit/look.ts` uses it. The colour of Blossom is `accent` of `pastel` in `design/colors.ts`. The width of red is `NEAR` in `edit/near-alarm.ts`.
