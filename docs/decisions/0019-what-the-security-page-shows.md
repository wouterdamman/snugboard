# 0019: What the Security page shows

- **Date:** 2026-12-29
- **Status:** accepted by the phase owner as a placeholder, Wouter decides
- **Decided by:** the phase owner, on the rule of the product owner: when in doubt, show it

## Question

Home Assistant does not say whether a door is outside, and some things that guard a house have no class. What belongs on the Security page, and when does it say that all is calm?

## Options

1. **Only what is surely security:** short, but a front door that nobody described is missing, and nobody notices.
2. **Everything that keeps people out or warns, and everything of which we cannot tell:** longer, and an inside door can be in it.

## Result

Option 2. The full table is in [contract 1.9, section 6](../contracts/1.9-pages.md).

- **Doors and windows:** all of them, until a person says that one is inside. We never guess from a name. The one place is `isInside` in `frontend/src/data/security.ts`; the setting itself is phase 2.
- **Added to locks, alarm panels, garage doors, gates and detectors:** sirens, covers without a known class, valves (in a group of their own, open is not a warning), binary sensors of class `lock`, `safety` and `tamper`, and a binary sensor that has no class because it does not report.
- **Not on the page:** binary sensors of class `problem`, numbers such as CO in ppm, motion and cameras. They stand in their room.
- **States:** arming, pending and disarming, and a lock or door that moves, count as open. A state that Home Assistant does not define is never calm. A jammed lock is an alarm.
- **Calm is said only when every item is live and reports.** One silent item, or old data, and the page says that instead. No word claims safe or secure.
- **Hidden and diagnostic items count too,** and are drawn when they warn or are silent.

## Reason

A missing door is a danger that nobody sees. An inside door too many is a nuisance that everybody sees, and phase 2 lets people remove it.

The argument against: a house with many inside doors gets a long list, and a list that is always long is read less. What needs attention therefore stands on top.
