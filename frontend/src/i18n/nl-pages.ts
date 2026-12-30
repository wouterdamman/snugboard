// The Dutch words of the pages. They come with `nl.ts`, never in the first load.
import type { PageMessages } from "./messages-pages.ts";

export const nlPages: PageMessages = {
  rooms: {
    groups: {
      attention: "Vraagt aandacht",
      lights: "Lampen",
      climate: "Klimaat",
      covers: "Zonwering en gordijnen",
      media: "Muziek, tv en camera's",
      entries: "Deuren en melders",
      devices: "Schakelaars en apparaten",
      readings: "Metingen",
    },
    emptyRoom: "In deze kamer is nog niets.",
    noLamps: "Er zijn nog geen lampen in dit huis.",
    noClimate: "Er zijn nog geen thermostaten of klimaatmetingen in dit huis.",
    on: (on, total) => (on === 0 ? "Alles uit" : `${on} van ${total} aan`),
    silent: (count) => (count === 1 ? "1 meldt zich niet" : `${count} melden zich niet`),
    noRoom: "Geen kamer",
    thermostats: "Thermostaten",
    room: "Kamer",
  },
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
};
