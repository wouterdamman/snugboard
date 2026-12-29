// The English line about security, for the home. In the first load, so few words.
import type { SecurityLineMessages } from "./messages-pages.ts";

const things = (count: number, one: string, many: string): string =>
  count === 1 ? `1 ${one}` : `${count} ${many}`;

export const enSecurityLine: SecurityLineMessages = {
  loading: "Loading",
  alarmNames: "Alarm",
  openNames: "Needs a look",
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
};
