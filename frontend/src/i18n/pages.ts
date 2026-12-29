// The words of the room, lamps and climate pages. They come with those pages, never in the first load.
import { languageOf } from "./first.ts";

export interface PageWords {
  readonly groups: Readonly<
    Record<
      "attention" | "lights" | "climate" | "covers" | "media" | "entries" | "devices" | "readings",
      string
    >
  >;
  readonly emptyRoom: string;
  readonly noLamps: string;
  readonly noClimate: string;
  /** The lamps that are on, of the ones that are there. */
  readonly on: (on: number, total: number) => string;
  readonly silent: (count: number) => string;
  readonly noRoom: string;
  readonly thermostats: string;
  readonly room: string;
}

const en: PageWords = {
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
};

const nl: PageWords = {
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
};

export function pageWords(language: unknown): PageWords {
  return languageOf(language) === "nl" ? nl : en;
}
