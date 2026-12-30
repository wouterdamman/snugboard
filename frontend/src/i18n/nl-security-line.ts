// The Dutch line about security, for the home. In the first load, so few words.
import type { SecurityStripMessages } from "./messages-pages.ts";

export const nlSecurityLine: SecurityStripMessages = {
  alarmNames: "Alarm",
  openNames: "Kijk even naar",
  silent: (count) => (count === 1 ? "1 ding meldt niets." : `${count} dingen melden niets.`),
};
