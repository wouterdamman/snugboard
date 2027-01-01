# 0056: Home on one screen, and the Media page

- **Date:** 2027-01-01
- **Status:** accepted
- **Decided by:** Wouter, from a second sketch by the product owner, after three rounds of remarks. No vote. Passed on by the product owner. What the sketch left open was filled in by the owner of phase 3 and agreed with the product owner, see "Filled in"
- **Replaces:** the form of Home with modules in [0049](0049-the-new-form-of-home.md): the title on a wide screen, the tiles on top, the place of Now and of the controls, and the two columns from 900 px. In [0052](0052-the-form-of-the-media-page.md): the way in by the tile, and a card for each speaker of a group. The conditions of 0052 that still fit stay, see below. In [0048](0048-the-form-of-the-controls.md): the place of the controls on Home

## Question

Wouter saw the form of 0049 and found a large screen too empty. Everything that he uses should be on it at once, as on the tablet that he has now. On a small screen parts should become smaller or fold away, and the larger the screen, the more it should show by itself.

## Result

Wouter saw Home built in the demo on 2027-01-01 and approved it. After that the heating and the speaker on it got fewer lines. He saw that too, the same day, and chose to keep it: only play or pause beside the music on Home, the previous and next track on the page of the room, and the heating on one line. With that the form of Home is final.

**Home**

1. **From about 1,100 px:** three columns. Left the clock, the date with the weather, and Now. In the middle every floor, with tiles that fill the width. Right the controls. A house like the demo house "family" fits on 1280 by 800 without scrolling.
2. **Narrower:** the same parts with one floor at a time and tabs to choose it. On a phone three rooms stand beside each other, and two when a word of a name does not fit in a third.
3. **It shows as much as fits**, measured and not by fixed widths. When room is short the controls give way first, one by one from the last. Then Now gets shorter, two at a time, and keeps at least two. The rooms never give way. Each of the two lists has a heading with a button that says how many more there are.
4. **A tap on that heading is the choice of the person.** It wins over the measuring and is kept on that device.
5. **A warning never hides behind the arrow**, however many there are, in Now and among the controls. So a garage door that is open always shows.
6. **The four tiles on top are gone.** The module Summary was never on `main` and leaves the format.
7. **What stands in the right column is a choice of the person.**

**Media**

1. Speakers that play together are one large card with one slider for the whole group, and a list of speakers with a switch and a volume for each. A speaker outside the group has a card of its own.
2. Its place is in the bar, while the module is on.

From 0052 stays: the page draws only the group that Home Assistant reports; the speakers keep the order of the floors and rooms; the speaker that leads has no switch; who plays something else says so before it joins.

## Filled in

| What the sketch left open | What was built | Why |
|---|---|---|
| The heading of the page | On a wide screen nobody sees a title. A screen reader still hears "Home". The pencil and the gear stand at the right end of the bar. On a phone the greeting stands between the buttons | A clock of 80 px says more there than the word "Home" |
| The line of what needs attention | Drawn by the page, as before. On a wide screen in the left column under the weather. An alarm stands on top over the whole width | A module can never hide it |
| The tile of a room | It keeps the button of the lamp and the humidity. The lamp shows only how many are on | The word did not fit in a third of a phone, and a screen reader still hears it |
| The controls with two columns | Under the rooms, not over the whole width | Otherwise there is a hole under the rooms on a screen of 1,024 px |
| With the menu of Home Assistant open | A screen of 1,280 px leaves about 1,024 px, so Home has the form with tabs | The form follows the room that there is |
| A large screen with room left | The tiles grow to 150 px with larger type, and then fewer stand beside each other | Asked by the product owner, because Wouter had called a large screen too empty. Four beside each other at 1920 px rather than five: with five the lower part stays empty |
| The button in the heading when everything fits on a wide screen | It is not there, unless somebody chose before on that device | Nothing is hidden, so it would only be one more thing to read |
| The heating and the speaker on Home in fewer lines, approved by Wouter afterwards | The temperature stands beside the buttons for the target, and the speaker has only play or pause, beside what plays, as in the sketch. Other tracks are on its card in the room | With the fonts of Linux and Android the four controls did not fit on 1280 by 800. Now about 145 px is left above the bar, and about 70 with a very wide font |
| Lamps and Media in the bar | Five places | Six are too narrow on a phone. Whether Energy takes the place of another one is asked when that page comes |

## A limit, not a wish

A home where no module is on keeps its Home as it was: larger tiles and every floor under each other. This is for the first load: the new form is a file of 43 kB that such a home does not fetch. It is not because that form is better for those homes. So the gear menu says in its first lines what can stand on Home while nothing is on.

## The argument against

- The same Home has another form on every width, and with every thing that goes on. A person who chose nothing can find a control folded that was open yesterday. That is why the choice is kept, and why nothing folds while somebody touches it.
- Small tiles say less at a glance than the large ones of 0049.
- On a wide screen nothing on Home says "Home" except the bar.

## To undo

Turn the modules off. The widths are in `layout/screen-controller.ts`, what gives way first is one function, `fit` in `modules/fit.ts`.
