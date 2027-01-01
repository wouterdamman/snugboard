// The words of the modules, in both languages: they are few, and only a home that turned a module on
// fetches them. A test looks that both languages have every word.
import type { Language } from "../i18n/messages.ts";
import type { GoingOn } from "./going-on.ts";

export interface ModuleWords {
  /** From midnight, 6, 12 and 18 o'clock, and while the time is not known. */
  readonly greetings: readonly [night: string, morning: string, afternoon: string, evening: string];
  readonly hello: string;
  /** By the state that Home Assistant has for the weather. */
  readonly weather: Readonly<Record<string, string>>;
  readonly noWeather: string;
  readonly summary: string;
  readonly media: string;
  readonly heating: (count: number) => string;
  readonly cooling: (count: number) => string;
  readonly drying: (count: number) => string;
  readonly thermostats: (count: number) => string;
  readonly noAction: string;
  readonly measures: string;
  readonly playing: (count: number) => string;
  readonly nothingPlays: string;
  readonly looks: (count: number) => string;
  readonly calm: string;
  readonly silent: string;
  readonly energy: string;
  readonly off: string;
  readonly now: string;
  readonly lamps: (count: number) => string;
  readonly on: string;
  readonly more: (count: number) => string;
  readonly fewer: string;
  /** Before the names of things that do not report. */
  readonly notKnown: string;
  readonly notNow: string;
  readonly controls: string;
  readonly failed: string;
  readonly going: Readonly<Record<GoingOn, string>>;
}

export const MODULE_WORDS: Readonly<Record<Language, ModuleWords>> = {
  en: {
    greetings: ["Good night", "Good morning", "Good afternoon", "Good evening"],
    hello: "Hello",
    weather: {
      "clear-night": "clear",
      cloudy: "cloudy",
      exceptional: "severe weather",
      fog: "fog",
      hail: "hail",
      lightning: "thunder",
      "lightning-rainy": "thunder and rain",
      partlycloudy: "partly cloudy",
      pouring: "pouring rain",
      rainy: "rain",
      snowy: "snow",
      "snowy-rainy": "sleet",
      sunny: "sunny",
      windy: "windy",
      "windy-variant": "windy and cloudy",
    },
    noWeather: "Weather not known",
    summary: "Summary",
    media: "Media",
    heating: (count) => `${count} heating`,
    cooling: (count) => `${count} cooling`,
    drying: (count) => `${count} drying`,
    thermostats: (count) => (count === 1 ? "1 thermostat" : `${count} thermostats`),
    noAction: "No heating or cooling",
    measures: "Measurements",
    playing: (count) => `${count} playing`,
    nothingPlays: "Nothing plays",
    looks: (count) => (count === 1 ? "1 needs attention" : `${count} need attention`),
    calm: "Nothing needs attention",
    silent: "Not reporting",
    energy: "Energy",
    off: "Off",
    now: "Now",
    lamps: (count) => (count === 1 ? "1 lamp" : `${count} lamps`),
    on: "On",
    more: (count) => `${count} more`,
    fewer: "Show fewer",
    notKnown: "Not known now",
    notNow: "Old data: what is going on is not known.",
    controls: "Controls",
    failed: "This part cannot be shown.",
    going: {
      on: "On",
      running: "Running",
      charging: "Charging",
      pluggedIn: "Plugged in",
      moving: "Moving",
      motion: "Motion",
      detected: "Detected",
      problem: "Problem",
      low: "Battery low",
      light: "Light",
      connected: "Connected",
      update: "Update available",
      open: "Open",
      opening: "Opening",
      closing: "Closing",
      playing: "Playing",
      cleaning: "Cleaning",
      mowing: "Mowing",
      returning: "Returning",
      error: "Error",
      heating: "Heating",
      cooling: "Cooling",
      drying: "Drying",
      rain: "Rain",
      pouring: "Pouring rain",
      snow: "Snow",
      sleet: "Sleet",
      hail: "Hail",
      thunder: "Thunder",
      thunderRain: "Thunder and rain",
      severe: "Severe weather",
    },
  },
  nl: {
    greetings: ["Goedenacht", "Goedemorgen", "Goedemiddag", "Goedenavond"],
    hello: "Hallo",
    weather: {
      "clear-night": "helder",
      cloudy: "bewolkt",
      exceptional: "extreem weer",
      fog: "mist",
      hail: "hagel",
      lightning: "onweer",
      "lightning-rainy": "onweer en regen",
      partlycloudy: "half bewolkt",
      pouring: "stortregen",
      rainy: "regen",
      snowy: "sneeuw",
      "snowy-rainy": "natte sneeuw",
      sunny: "zonnig",
      windy: "winderig",
      "windy-variant": "winderig en bewolkt",
    },
    noWeather: "Weer niet bekend",
    summary: "Overzicht",
    media: "Media",
    heating: (count) => `${count} verwarmt`,
    cooling: (count) => `${count} koelt`,
    drying: (count) => `${count} ontvochtigt`,
    thermostats: (count) => (count === 1 ? "1 thermostaat" : `${count} thermostaten`),
    noAction: "Geen verwarming of koeling",
    measures: "Metingen",
    playing: (count) => `${count} speelt`,
    nothingPlays: "Er speelt niets",
    looks: (count) => (count === 1 ? "1 vraagt aandacht" : `${count} vragen aandacht`),
    calm: "Niets vraagt aandacht",
    silent: "Meldt niet",
    energy: "Energie",
    off: "Uit",
    now: "Nu",
    lamps: (count) => (count === 1 ? "1 lamp" : `${count} lampen`),
    on: "Aan",
    more: (count) => `Nog ${count}`,
    fewer: "Minder tonen",
    notKnown: "Nu niet bekend",
    notNow: "Oude gegevens: wat er nu gebeurt is niet bekend.",
    controls: "Bediening",
    failed: "Dit deel kan niet worden getoond.",
    going: {
      on: "Aan",
      running: "Bezig",
      charging: "Laadt op",
      pluggedIn: "Aangesloten",
      moving: "Beweegt",
      motion: "Beweging",
      detected: "Gemeld",
      problem: "Probleem",
      low: "Batterij laag",
      light: "Licht",
      connected: "Verbonden",
      update: "Update beschikbaar",
      open: "Open",
      opening: "Gaat open",
      closing: "Gaat dicht",
      playing: "Speelt",
      cleaning: "Maakt schoon",
      mowing: "Maait",
      returning: "Gaat terug",
      error: "Storing",
      heating: "Verwarmt",
      cooling: "Koelt",
      drying: "Ontvochtigt",
      rain: "Regen",
      pouring: "Stortregen",
      snow: "Sneeuw",
      sleet: "Natte sneeuw",
      hail: "Hagel",
      thunder: "Onweer",
      thunderRain: "Onweer en regen",
      severe: "Extreem weer",
    },
  },
};
