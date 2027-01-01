// The words of the modules, in both languages: they are few, and only a home that turned a module on
// fetches them. A test looks that both languages have every word.
import type { Language } from "../i18n/messages.ts";
import type { GoingOn } from "./going-on.ts";

export interface ModuleWords {
  /** By the state that Home Assistant has for the weather. */
  readonly weather: Readonly<Record<string, string>>;
  readonly noWeather: string;
  readonly silent: string;
  readonly off: string;
  readonly now: string;
  readonly lampsOn: (count: number) => string;
  readonly nothing: string;
  readonly more: (count: number) => string;
  readonly fewer: string;
  /** What stands above the floors when one shows at a time. */
  readonly floors: string;
  readonly group: string;
  readonly allLamps: string;
  readonly noneOn: string;
  readonly allOff: string;
  readonly someLeft: string;
  /** Before the names of things that do not report. */
  readonly notKnown: string;
  readonly notNow: string;
  readonly controls: string;
  readonly failed: string;
  readonly going: Readonly<Record<GoingOn, string>>;
  /** By the unit of Home Assistant for a length of time: one, and more. For a screen reader. */
  readonly time: Readonly<Record<string, readonly [one: string, more: string]>>;
  /** The units whose short form nobody says in this language: on the screen they are whole words too. */
  readonly noShort: readonly string[];
}

export const MODULE_WORDS: Readonly<Record<Language, ModuleWords>> = {
  en: {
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
    silent: "Not reporting",
    off: "Off",
    now: "Now",
    lampsOn: (count) => `${count} on`,
    nothing: "Nothing is going on now.",
    more: (count) => `${count} more`,
    fewer: "Less",
    floors: "Floors",
    group: "Group",
    allLamps: "All lights",
    noneOn: "All off",
    allOff: "Turn off",
    someLeft: "Not every light went off",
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
    time: {
      s: ["second", "seconds"],
      min: ["minute", "minutes"],
      h: ["hour", "hours"],
      d: ["day", "days"],
    },
    noShort: [],
  },
  nl: {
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
    silent: "Meldt niet",
    off: "Uit",
    now: "Nu",
    lampsOn: (count) => `${count} aan`,
    nothing: "Er is nu niets bezig.",
    more: (count) => `Nog ${count}`,
    fewer: "Minder",
    floors: "Verdiepingen",
    group: "Groep",
    allLamps: "Alle lampen",
    noneOn: "Alles uit",
    allOff: "Uitzetten",
    someLeft: "Niet elke lamp ging uit",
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
    time: {
      s: ["seconde", "seconden"],
      min: ["minuut", "minuten"],
      h: ["uur", "uur"],
      d: ["dag", "dagen"],
    },
    noShort: ["h", "d"],
  },
};
