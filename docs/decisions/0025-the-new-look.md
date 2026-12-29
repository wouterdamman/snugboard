# 0025: The new look: compact cards, rows and the navigation at the bottom

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** Wouter, after he compared pictures of the look until now with a proposal. Passed on by the product owner. No vote
- **Replaces parts of:** [0013](0013-look-tap-and-shutters.md) (the accent border of a tile), [0017](0017-thermostat-and-media-cards.md) (the width at which a card gets its wide form) and [0018](0018-form-of-home-and-room.md) (the sections of a room below each other), and the placeholders of the [design guide](../design-guide.md) about the navigation, the history button and the lamp group. Those decisions are not rewritten; what is not named here stays

## Decided by Wouter

1. **The proposal is built.**
   - The navigation is at the bottom of every screen, a desktop too.
   - A lamp is a compact card: one line with the name, which opens the history, and the value, which is the switch. Under it a thick slider. The colour temperature sits behind a button of its own.
   - A lamp group is one card. It does not list its lamps, because each has a card of its own.
   - What only tells something, or only switches, is a row. The rows of a section share one card.
   - The room page and the Security page have two columns when there is room, and one on a phone.
   - Rooms share a row on the Lamps page.
2. **The ring around a room tile means "in use":** a motion, occupancy or presence sensor reports it, or a lamp is on, or media plays. A dot is there only for a sensor.
3. **The value is the switch.** There is no separate button for on and off.

## The arguments against

- **Navigation at the bottom:** it takes about 84 px of height on a wide screen, and a mouse is often closer to the side.
- **The ring:** a lamp that somebody forgot also says "in use". So the ring never becomes words about presence when only a lamp or media causes it.
- **The value as the switch:** it is less obvious than a button that says "Turn off". Wouter knows this and chose it. A screen reader hears what it does, and the value looks like a button.
- **Rows:** a door that is open is less loud in a row than on a card of its own. What needs attention therefore stands on top, with a sign and a word in the accent colour.
- **Compact groups:** you no longer see in the card of a group which lamp is on. The lamps stand next to it.

## Rules that came with it

- **Attention and alarm.** The pill for attention has the full accent colour with a sign and a word, and no ring. The pill of an alarm has the full alarm colour, and its border replaces the ring.
- **Old data** has no ring, no lit pill, no lit motion, no lit slider and no control that works. A calm safety state says "Not known" in a row too (threats T14 and T15).
- **A thick slider and a finger.** A finger that moves up or down scrolls the page and changes nothing. A finger that moves sideways slides, and one call is sent when it lets go. A tap sets the value at that place, because not everybody can drag (WCAG 2.5.7). Browsers differ here, so the slider decides it itself.
- **Dragging a lamp that is off** turns it on at that brightness. The brightness of a group is one call to the group; its switch still calls each lamp, so that a partial result can be told.
- **What needs attention keeps its order.** Cards and rows follow each other there, so an alarm is always first.
- **The home uses its full width.** The columns that no floor uses are left out, so the tiles get wider. The other rules of [0023](0023-floors-and-more-sensors.md) stay.
- **A tile is 126 px high** on a tablet and a desktop (it was 118), so that tiles next to each other stay in line when one of them needs three lines.
- **A name next to the humidity** never breaks in the middle of a word: the humidity goes under it. A water drop shows that the number is no brightness.
- **The wide form** of the thermostat and the media player starts at 28 em (420 px) instead of 22. At 22 em a phone got it too, and its head was squeezed against the top.
- **The page takes no press after a move** ([0024](0024-focus-and-presses-when-cards-move.md)): a row is a cell like a card, so this holds for rows as well.

## Size limits

The old form was removed first: the side navigation, the list and the buttons of a lamp group, the history icon, and the code that measured where a message fits on a tile. The first load and a page after it stay within their limits. All the cards together do not, because two forms are really more than one: the row, the grouping in rows and cards, and a slider that knows a scroll from a slide.

| Limit | Was | Is | Measured |
|---|---|---|---|
| A page after the first load | 81.5 kB | 81.5 kB | 75.1 kB |
| The same with every card | 117.5 kB | 126 kB | 124.4 kB |
| The Cards view of the demo | 122.4 kB | 128 kB | 126.4 kB |

## Speed

More cards fit on the first screen now: 23 lamps on a tablet instead of 14. That cost 50 to 200 ms, so three things changed with it.

- The card for things without a card of their own, with all its words for states, has a file of its own: 9 kB less for every other page.
- The first cells of a page are drawn at once, not after a first look at empty cells.
- The climate page asks for the card of a fan at once when it has one or two thermostats; it was 200 ms later without that.

The speed test got stricter with it: a cell on the screen that has not drawn its card yet counts as not ready.

The build also takes more white space out of the styles, about 1 kB in each large file. The speed budget of 2,000 ms and the profile of the test did not change.
