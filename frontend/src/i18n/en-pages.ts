// The English words of the pages. One key per page; the line on the home is in its own file.
import { enSecurityLine } from "./en-security-line.ts";
import type { PageMessages } from "./messages-pages.ts";

export const enPages: PageMessages = {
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
  homeSecurity: enSecurityLine,
};
