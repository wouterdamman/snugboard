// The Dutch line about security, for the home. In the first load, so few words.
import type { SecurityLineMessages } from "./messages-pages.ts";

export const nlSecurityLine: SecurityLineMessages = {
  loading: "Laden",
  alarmNames: "Alarm",
  openNames: "Kijk even naar",
  none: "Geen deuren, sloten of melders om in de gaten te houden.",
  alarm: (count) =>
    count === 1 ? "Alarm: 1 ding heeft je nu nodig." : `Alarm: ${count} dingen hebben je nu nodig.`,
  open: (count) =>
    count === 1
      ? "1 ding is open, ontgrendeld of actief."
      : `${count} dingen zijn open, ontgrendeld of actief.`,
  silent: (count) => (count === 1 ? "1 ding meldt niets." : `${count} dingen melden niets.`),
  unsure: (count) =>
    count === 1
      ? "Oude gegevens: wat 1 ding doet, is nu niet bekend."
      : `Oude gegevens: wat ${count} dingen doen, is nu niet bekend.`,
  calm: (count) =>
    count === 1
      ? "1 ding meldt zich, en niets vraagt aandacht."
      : `Alle ${count} melden zich, en niets vraagt aandacht.`,
};
