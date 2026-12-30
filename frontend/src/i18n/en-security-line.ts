// The English line about security, for the home. In the first load, so few words.
import type { SecurityStripMessages } from "./messages-pages.ts";

export const enSecurityLine: SecurityStripMessages = {
  alarmNames: "Alarm",
  openNames: "Needs a look",
  silent: (count) =>
    count === 1 ? "1 thing is not reporting." : `${count} things are not reporting.`,
};
