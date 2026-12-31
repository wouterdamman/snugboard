// The English words of the pages. They come with `en.ts`, never in the first load.
import type { PageMessages } from "./messages-pages.ts";

const things = (count: number, one: string, many: string): string =>
  count === 1 ? `1 ${one}` : `${count} ${many}`;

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
    line: {
      loading: "Loading",
      none: "No doors, locks or detectors to watch.",
      alarm: (count) => `Alarm: ${things(count, "thing needs", "things need")} you now.`,
      open: (count) => `${things(count, "thing is", "things are")} open, unlocked or active.`,
      silent: (count) => `${things(count, "thing is", "things are")} not reporting.`,
      unsure: (count) =>
        `Old data: the state of ${things(count, "thing", "things")} is not known right now.`,
      calm: (count) =>
        count === 1
          ? "1 thing reports, and nothing needs attention."
          : `All ${count} report, and nothing needs attention.`,
    },
    leftOut: (count) =>
      count === 1
        ? "1 thing is left out in the safety settings. An alarm of it still shows here."
        : `${count} things are left out in the safety settings. An alarm of them still shows here.`,
    settings: "Safety settings",
    lost: "The safety settings were damaged and are gone. Until they are chosen again, everything asks first, and nothing here says that a sensor is missing.",
    lostAsk: "An administrator can choose them again.",
    copy: (when) =>
      `The safety settings were damaged and came back from a copy of ${when}. What was chosen after that is not in it.`,
    copyAsk: "An administrator can look whether they are still right.",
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
