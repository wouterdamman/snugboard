# 0020: The temperature of a room that names no sensor

- **Date:** 2026-12-29
- **Status:** accepted
- **Decided by:** a vote, 2-1

## Question

In Home Assistant a person can name the temperature and the humidity sensor of an area. Most homes have not done that, and then every room tile shows a dash. May Snugboard choose a sensor itself?

## Options

1. **A1, the only sensor:** when the room has exactly one temperature sensor, use it.
2. **A2, a rule for several:** also with more sensors, for example the middle value.
3. **A3, keep the dash:** only what the area names.
4. **A4, thermostat first:** when the room has exactly one thermostat, what it measures; otherwise A1.

## Votes

| Voter | Angle | Choice | Reason | Strongest argument against |
|---|---|---|---|---|
| 1 | Consistency with the guide | A3 | We never guess, and a wrong number is worse than no number | Without settings most rooms show a dash, and the promise is a good dashboard without settings |
| 2 | Use and readability | A4 | A thermostat measures the room, and one sensor is nearly always the right one | A single sensor can be in a fridge |
| 3 | Technique and upkeep | A4 | A short rule that can be tested and explained, and a named sensor simply wins | A single sensor within the limits can still be the wrong one |

## Result

A4, two votes to one, with these limits:

- **A named sensor always wins.** When it is missing, silent or not a temperature, the tile shows the dash and nothing takes its place.
- **One thermostat:** its `current_temperature`. Two or more thermostats, or one without a number: the dash. No sensor takes over.
- **No thermostat and exactly one temperature sensor:** that one, when it says 10 to 40 °C (converted from its own unit). So a fridge, a freezer and an oven give a dash.
- **Humidity:** only the last step, without the range.
- **We count what exists, not what reports.** Hidden and diagnostic things do not count. When a sensor in the room has no state at all, nobody knows what it measures, and the tile shows the dash.

The rule is `roomReading` in `frontend/src/data/room-reading.ts`. It also says why it chose a thing, so that the settings of phase 2 can show and change it. The voters had two ranges, 10 to 40 and 5 to 45 °C. The narrower one was taken, because it answers the argument about the fridge.

## Reason

Installing Snugboard and doing nothing must give a good dashboard. The losing argument stays true: one sensor in a cupboard or outside, between 10 and 40 °C, is shown as the temperature of the room. Naming the right sensor in the area repairs it.
