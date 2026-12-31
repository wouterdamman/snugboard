# 0041: Choices after step 3 of phase 2: the room tile and the setup

- **Date:** 2026-12-31
- **Status:** accepted. The order of the setup is replaced by [0042](0042-order-of-the-setup-and-words-next-to-signs.md)
- **Decided by:** Wouter answered the first four questions on 2026-12-30, passed on by the product owner. The rest: the product owner. No vote

## What Wouter chose

1. **A hidden lamp that is on does not count** on the tile of its room.
2. **A door that is marked as inside shows nothing on the tile when it is open.** Smoke, gas, water and carbon monoxide always show, whatever the settings say.
3. **The setup does not ask which colours are hard to tell apart.** On one condition: no state is told by colour alone. A state that has only a colour is a fault, and is repaired.
4. **The words of the setup stay**, such as "Make it yours", "Not now", "Start" and "What is easy for you?".

## What the product owner chose

These were placeholders. They stay until somebody asks for something else.

**Safety settings ([2.5b](../contracts/2.5b-safety.md))**

- A sensor that must be there and is gone shows under its id.
- Until the safety settings are read, the lamp button of a tile does nothing and other controls ask first.
- The button for the safety settings is at the bottom of Security, for administrators only.
- The hours to choose from are 6, 12, 24, 48, 72 and 168.
- When two administrators change the lists at once, the lists come together per thing.
- A list shows 12 things before somebody searches.
- The question before a lock also says its name in Home Assistant.

**The pencil of a room ([2.5a](../contracts/2.5a-room.md))**

- Every thing is a line with buttons.
- Something from another room does not count on the tile, and is not twice on Lamps or Climate.
- A room without a thermometer shows no dash.
- A long state is shown in full. This replaces the 40 characters of [0027](0027-lamps-states-and-rooms-without-a-lamp.md).

**The setup ([2.2](../contracts/2.2-setup.md))**

- The invitation is a row above the navigation on Home. The order is doors, house, you.
- "Not now" skips the questions about the house and about the person.
- The question about the person says that an administrator can look up the answers.
- The language is in the gear menu too.
- The first question shows switches, buttons and scripts. Blinds, lamps and fans are folded away under it.

## The arguments against

- Somebody who hid a lamp does not see on Home that it is still on.
- An inside door that matters after all, for example to a cellar, is quiet until an administrator takes it off the list.
- A person who does not know that signs and words are there may miss a question about colours.
