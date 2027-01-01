# 0046: The setup is one card, with a small Home beside it

- **Date:** 2027-01-01
- **Status:** accepted
- **Decided by:** Wouter. No vote: he chose between two designs that he could click through

(0044 and 0045 are used on the branch of phase 3.)

## Question

Wouter looked at the setup at the gate of phase 2. He did not pass the gate: he wanted this repaired first. The questions stood at the left with half of the screen empty. There were two titles, two ways back and a bar far below the choices. The choices were loose buttons of different widths, and what was chosen had only a tiny tick. What should the setup look like?

## Options

1. **A, one calm card.** The question alone in the middle of the page.
2. **B, a card in two parts.** The question at the left, and an example that follows every answer at the right.

## Result

B on a tablet and a computer, A on a phone.

- **One card in the middle**, with one title: the question. A screen reader hears "Question 2 of 5" before it. At the top: a cross that leaves the setup, the progress as a bar of parts, and Skip. At the bottom: Back, from the second question on, and one wide button to go on. That row stays in sight on a low screen.
- **The example** is a small Home with real rooms of the home, drawn with the tile of Home. It has the look that is being chosen and leaves out the rooms that are switched off. It shows lamps, media players and temperature only, never a door, a lock or a detector: a picture must not look like an alarm. Nothing in it can be pressed, and a screen reader does not hear it.
- **One subject per question.** The rooms are a question of their own now: five for an administrator, two for everybody else. The order you, language, house stays ([0042](0042-order-of-the-setup-and-words-next-to-signs.md)). A room that was left out before is in the list too, so it can come back. It was missing there.
- **Three forms for a choice**, also in the gear menu:
  - equal pictures in a grid, for what you choose with your eyes: size of the text, font, background, ready-made colours;
  - rows with a round mark, for one of several;
  - rows with a switch and a short explanation, for on and off.

  A chosen picture has a border, a soft fill and a tick in a circle, so never colour alone.
- **Five sizes of text**: 85 (Small), 100, 120, 150 and 200 %. They stand on one line, or in rows of three, or under each other: the first where every word fits. So no picture is alone on a line. The gear menu keeps the steps of 10 % under them. Another size that somebody stored stands between the five as a percentage. The two smallest kinds of text stop at 92 %, so no text is under 11 px.
- **The invitation is a card above the rooms**, under the line for what needs attention. The page keeps a place of 118 px for it from the moment that it knows that the questions are open. On a phone the card is higher than that. When the rooms move, the page takes no press for 0.8 seconds, as in [0024](0024-focus-and-presses-when-cards-move.md).
- **Escape leaves the setup**, as the cross does, with the question about what is not kept yet. In a search box with text it empties the box.

The files with the names of the two fonts also have "Aa" now. They are 3.3 and 2.1 kB.

## The room tile, after his second look

On the same day Wouter looked again. The tile in the example, and on Home, was ugly when the pill of the lamp did not fit beside the temperature with its signs: the pill went to the left and touched the name. The product owner decided the form for every room tile:

- **The top line has the temperature at the left and the pill at the right**, and nothing else. Where the text is too large for both, the pill goes under the temperature, still at the right, and on tiles of one width this happens at once for the usual words.
- **The name is at the bottom left, and the small signs are at the right in its row**: media, in use, and the lamp when a warning has the place of the pill. The lamp sign stays a button of 44 px, and that button ends under the pill: a press anywhere on a warning opens the room. The humidity closes the row.
- **On a narrow tile the humidity goes first**, to a line under the name. In a house with a humidity somewhere, every narrow tile keeps that line, so the names of a row stand at one height. Then the name wraps. Signs that leave no room for the longest word of the name go down to the line of the humidity: a word is never broken for a sign.
- **With "Words next to signs"** the name comes right after the top line, at one height on every tile, and the lines under it have the same distances.
- At least 8 px between a sign and the name or the temperature.

The button of the tile now lies under everything and says the whole tile in its name. Before, the content was drawn twice to keep the two buttons apart.

## Reason

Somebody who sets up a home sees at once what an answer does, and the eye finds one thing per screen. A phone has no room for an example, and there the whole page shows the answer anyway.

Against the form of the tile: a narrow tile without a humidity has an empty line at the bottom when another room has one, and at 150 px "Open" and "Alarm" do not fit beside the temperature.

Against the setup: it is 10.6 kB larger and the gear menu 4.9 kB, and a fifth question is one more tap. Only who opens them downloads them, and the first load did not grow. The invitation also takes room above the rooms until somebody answers it.

To undo it: `edit/setup-page.ts` for the card and the example, `edit/picks.ts` for the forms of a choice, `setup` in `edit/editor.ts` for the questions, `cards/room-tile.ts` for the tile.
