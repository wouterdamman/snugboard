# 0026: One rule for what watches over the house, and old data on a tile

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** the product owner, after the check of the new look by Fable. No vote: it repairs faults
- **Adds to:** [0019](0019-what-the-security-page-shows.md), [0023](0023-floors-and-more-sensors.md) and [0025](0025-the-new-look.md), which stay as they are
- **Changed in one part by:** [0028](0028-choices-at-the-gate-of-phase-1.md): a hidden sensor without a class that is unavailable no longer speaks on the room tile

## What was wrong

- A glass break, tamper or safety sensor in alarm was a calm grey row: "Device", without a sign or a colour. A siren that sounds had the same form.
- The tile of that room said "Off". It had a list of its own of what to look at, and that list did not know these sensors.
- On old data a tile that said "Off" or "1 on" stayed as bright as on live data, next to quiet tiles that said "Not known".

## Decision

1. **`securityLevel` in `data/security.ts` is the only rule** for how bad something is. The Security page, the room tile and the rows of things without a card of their own use it. `isWatched` says what it is about: everything that the Security page counts, hidden and diagnostic things too.
2. **A row says the state first** ("Glass breaking", "On"), with the sign and the colour of an alarm or of attention. A state that Home Assistant does not define says "Not reporting" there, as everywhere.
3. **The tile says** "Alarm" for an alarm, "Check sensor" for something that does not report, and "Open" for what is open or moves. Anything else that asks for a look says "Needs attention": a lock that is unlocked, a vibration, an alarm panel that waits.
4. **On old data a tile without a warning is quiet.** It keeps its word and gets the colour of secondary text, which meets the same contrast requirement as other text. A warning stays as it is.
5. **A test walks everything that the page counts**, from all domains, classes and states, and fails when the tile or the card disagrees. A new kind is walked by itself.

## What this changes for a person

More rooms speak now. The tile follows a lock, an alarm panel, a siren, a valve and a cover without a class too, so a room with an unlocked door says "Needs attention", as the Security page already did. A binary sensor without a class that is unavailable counts on the tile also when it is hidden; before, only a visible one did.

## The argument against

A blind that has no class in Home Assistant can be a garage door, so its room says "Open" while it is open. Giving it its class in Home Assistant ends that. A tile that says nothing while the Security page warns would be worse.
