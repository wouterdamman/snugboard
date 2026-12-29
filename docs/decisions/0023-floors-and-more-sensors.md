# 0023: Floors share a row, and glass break and vibration sensors are on the Security page

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** Wouter, who answered four questions. Passed on by the product owner. No vote

## Questions and answers

1. **Room tiles on a phone:** the number of columns keeps following the width. No change.
2. **Small floors on a wide screen:** they may stand next to each other, by the same rule.
3. **Security page:** glass break sensors and vibration sensors both belong on it.
4. **Doors and windows:** all of them keep counting as outside ones until the settings of phase 2. This confirms that point of [0019](0019-what-the-security-page-shows.md).

## How floors share a row

- The page has one set of columns, the one the tiles already had. A floor is as many columns wide as it has rooms, and a floor with more rooms than columns has rows of its own. So no tile changes its size.
- Only the width decides, not the type of the screen. With one column, as on most phones, nothing changes.
- The order stays the order of Home Assistant, for reading and for the Tab key. An empty place at the end of a row stays empty.
- Where there is more than one column, a thin line under the heading shows which rooms belong to it. A long name grows upwards, so the tiles of a row stay in line.

## What the sensors say

Read in Home Assistant (`binary_sensor/const.py` and `strings.json`, 2026.11.0 and 2026.12.3):

| Class | "On" means there | Here |
|---|---|---|
| `glass_break` | Glass break detected | An alarm |
| `vibration` | Vibration detected | Asks for a look, no alarm |
| `sound` | Sound detected | Not on the page |

- **Vibration** asks for attention and is no alarm. Wouter chose it knowing that such a sensor is often on a washing machine.
- **Sound** is not broken glass, and Home Assistant has a class of its own for glass. A sensor that reports broken glass as `sound` is missed until its class is changed in Home Assistant.
- Both sensors follow the one rule for old and missing data (`isReliedOn` and `warns` in `frontend/src/data/security.ts`).
- The line "open, unlocked or busy" became "open, unlocked or active", which is true for a vibration too.

The argument against: a washing machine puts the sign on the navigation every time it runs. Phase 2 must let a person take a sensor off the page.
