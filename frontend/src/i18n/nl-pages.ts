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
    line: {
      loading: "Laden",
      none: "Geen deuren, sloten of melders om in de gaten te houden.",
      alarm: (count) =>
        count === 1
          ? "Alarm: 1 ding heeft je nu nodig."
          : `Alarm: ${count} dingen hebben je nu nodig.`,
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
    },
    leftOut: (count) =>
      count === 1
        ? "1 ding is weggelaten in de veiligheidsinstellingen. Een alarm ervan staat hier wel."
        : `${count} dingen zijn weggelaten in de veiligheidsinstellingen. Een alarm ervan staat hier wel.`,
    settings: "Veiligheidsinstellingen",
    lost: "De veiligheidsinstellingen waren beschadigd en zijn weg. Tot ze opnieuw zijn gekozen, wordt alles eerst gevraagd, en staat hier niet of er een sensor ontbreekt.",
    lostAsk: "Een beheerder kan ze opnieuw kiezen.",
    copy: (when) =>
      `De veiligheidsinstellingen waren beschadigd en komen uit een kopie van ${when}. Wat daarna is gekozen, zit er niet in.`,
    copyAsk: "Een beheerder kan kijken of ze nog kloppen.",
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
