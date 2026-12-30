// The English words of the pages. They come with `en.ts`, never in the first load.
import type { PageMessages } from "./messages-pages.ts";

export const enPages: PageMessages = {
  rooms: {
    groups: {
      attention: "Needs attention",
      lights: "Lamps",
      climate: "Climate",
      covers: "Blinds and curtains",
      media: "Music, TV and cameras",
      entries: "Doors and detectors",
      devices: "Switches and devices",
      readings: "Measurements",
    },
    emptyRoom: "There is nothing in this room yet.",
    noLamps: "There are no lamps in this home yet.",
    noClimate: "There are no thermostats or climate measurements in this home yet.",
    on: (on, total) => (on === 0 ? "All off" : `${on} of ${total} on`),
    silent: (count) => (count === 1 ? "1 does not report" : `${count} do not report`),
    noRoom: "No room",
    thermostats: "Thermostats",
    room: "Room",
  },
  security: {
    groups: {
      locks: "Locks and alarm panels",
      entries: "Garage doors and gates",
      doors: "Doors and windows",
      detectors: "Detectors and sirens",
      valves: "Valves",
    },
    attention: "Needs attention",
    empty:
      "Locks, alarm panels, doors, windows, detectors and valves show up here when Home Assistant has them.",
    hiddenCalm: (count) =>
      count === 1
        ? "1 hidden or technical thing is counted above, not shown."
        : `${count} hidden or technical things are counted above, not shown.`,
  },
};
