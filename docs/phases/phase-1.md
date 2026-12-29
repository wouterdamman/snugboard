# Phase 1: Engine

Status: started on 2026-12-29, after the product owner passed the gate of phase 0 provisionally ([0012](../decisions/0012-night-run-without-waiting.md)). Wouter still judges that gate himself.

Wave A (now): 1.1, 1.2, 1.8 and then 1.3. The other sub-phases wait for the product owner.

Taken from [PROJECT.md](../PROJECT.md), section 6. If the two differ, PROJECT.md wins.

**Goal:** install it, do nothing, and have a beautiful working dashboard.

## Sub-phases and dependencies

| # | Sub-phase | Delivers | Depends on |
|---|---|---|---|
| 1.1 | Card research | Checklist of cards in UI Lovelace Minimalist, Mushroom and Dwains Dashboard Next, plus what users keep asking for. Inspiration only | none |
| 1.2 | Data layer | Reads floors, areas, devices and entities. Sorts them into types. Handles missing areas, groups, hidden and unavailable items | 0.1, 0.5 |
| 1.3 | Card base | Shared behaviour: states, tap, hold, focus, labels, errors, translation | 0.6, 1.2 |
| 1.4 | Cards A | Room tile, lamp, lamp group, switch, blinds, door, window, motion, temperature and humidity | 1.1, 1.3 |
| 1.5 | Cards B | Climate, media, camera, lock, garage door, alarm panel, fan, vacuum, battery, smoke, CO and water leak | 1.1, 1.3 |
| 1.6 | Fallback card | A decent generic card for every type without its own card | 1.3 |
| 1.7 | History pop-up | Lamp and door history, temperature and humidity graph. Averages in the line, real highest and lowest values in the table | 1.3 |
| 1.8 | Layouts | Phone, tablet and desktop, with an override per device | 0.6 |
| 1.9 | Pages | Home, room page, lamps, climate and security. Security shows only security: locks, garage, alarms and outside doors | 1.2, 1.4, 1.5, 1.6, 1.7, 1.8 |
| 1.10 | Hardening | Speed, accessibility, lost connection and large houses | 1.9 |

**In parallel:** 1.1, 1.2 and 1.8. After 1.3: 1.4 to 1.7 at the same time. 1.4 and 1.5 are the heaviest and may need two leads each.

**Lessons from the current dashboard**

- Never show "everything is fine" when a sensor is not reporting.
- An inside door belongs on its room page, not on the security page.
- A longer period can never have a lower peak than a shorter one.

**Done when:** a stranger's test setup gives a good dashboard with no settings, and Fable approves it on all three screen types.

## Security acceptance points

From the [threat model](../security/threat-model.md). Short extra points for the gate:

- The confirmation step cannot be passed by a double tap or key repeat, works only on live data, never on `toggle`, and closes when the state changes (T01).
- The Security page never says "all secure" unless every item is live, and shows the age of each silent device (T15). An alert in an alarm state is never hidden by settings (T33).
- Every link or picture address from data passes one check with exact prefixes, and styles never come from data (T09).

## Gate

Question for Wouter: **Would I be proud to show this?**

The gate opens only after an independent report from Fable and Wouter's explicit approval. Phase 2 does not start before that.
