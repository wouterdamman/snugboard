// The Dutch words of the pages. One key per page; the line on the home is in its own file.
import type { PageMessages } from "./messages-pages.ts";
import { nlSecurityLine } from "./nl-security-line.ts";

export const nlPages: PageMessages = {
  security: {
    groups: {
      locks: "Sloten en alarmpanelen",
      entries: "Garagedeuren en poorten",
      doors: "Deuren en ramen",
      detectors: "Melders en sirenes",
      valves: "Kleppen",
    },
    attention: "Vraagt aandacht",
    empty:
      "Sloten, alarmpanelen, deuren, ramen, melders en kleppen staan hier zodra Home Assistant ze heeft.",
    hiddenCalm: (count) =>
      count === 1
        ? "1 verborgen of technisch ding is hierboven meegeteld, niet getoond."
        : `${count} verborgen of technische dingen zijn hierboven meegeteld, niet getoond.`,
  },
  homeSecurity: nlSecurityLine,
};
