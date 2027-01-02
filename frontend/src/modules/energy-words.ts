// The words of the Energy page, in both languages: only a home that turned it on fetches them. The type says that
// both languages have every word.
import type { Language } from "../i18n/messages.ts";
import type { ShareName } from "./energy-plan.ts";

export interface EnergyWords {
  readonly now: string;
  readonly sun: string;
  readonly house: string;
  readonly houseWithCar: string;
  readonly fromGrid: string;
  readonly toGrid: string;
  /** The same two in the small boxes of today: three beside each other on a phone. */
  readonly from: string;
  readonly back: string;
  readonly notKnown: string;
  /** Before the parts of the bar. */
  readonly goes: string;
  readonly goal: Readonly<Record<ShareName, string>>;
  readonly today: string;
  readonly used: string;
  /** After a heading whose numbers are old. */
  readonly upTo: (time: string) => string;
  readonly day: string;
  readonly perHour: string;
  readonly noDay: string;
  /** The line of the day for a screen reader: what, and how to read along it. */
  readonly along: string;
  readonly most: (what: string, power: string, time: string) => string;
  readonly nowTime: string;
  readonly battery: string;
  readonly level: string;
  readonly charges: (power: string) => string;
  readonly gives: (power: string) => string;
  readonly atRest: string;
  readonly full: (time: string) => string;
  readonly charger: string;
  readonly charging: string;
  readonly notCharging: string;
  readonly allSun: string;
  readonly partSun: string;
  readonly carLevel: string;
  readonly devices: string;
  readonly noDevices: string;
  readonly periods: string;
  readonly none: string;
  readonly toExtras: string;
  readonly failed: string;
}

export const ENERGY_WORDS: Readonly<Record<Language, EnergyWords>> = {
  en: {
    now: "Now",
    sun: "Sun",
    house: "House",
    houseWithCar: "House with the car",
    fromGrid: "From the grid",
    toGrid: "To the grid",
    from: "From grid",
    back: "To grid",
    notKnown: "Not known",
    goes: "Where the sun goes",
    goal: { house: "House", car: "Car", battery: "Battery", grid: "Grid" },
    today: "Today",
    used: "Used",
    upTo: (time) => `until ${time}`,
    day: "Last 24 hours",
    perHour: "per hour",
    noDay: "Home Assistant has no history of this yet.",
    along: "Power in the last 24 hours. Use the arrow keys to go along the line.",
    most: (what, power, time) => `${what}: at most ${power}, around ${time}.`,
    nowTime: "now",
    battery: "Home battery",
    level: "Charged",
    charges: (power) => `Charges with ${power}`,
    gives: (power) => `Gives ${power}`,
    atRest: "At rest",
    full: (time) => `Full around ${time}`,
    charger: "Charger",
    charging: "Charging",
    notCharging: "Not charging",
    allSun: "all from the sun",
    partSun: "part of it from the sun",
    carLevel: "Car charged",
    devices: "Devices now",
    noDevices: "No device uses much now.",
    periods: "Day, month and year",
    none: "There is no meter to show. Set up energy in Home Assistant, or choose sensors under Settings, Extras.",
    toExtras: "Go to Extras",
    failed: "The energy settings of Home Assistant could not be read.",
  },
  nl: {
    now: "Nu",
    sun: "Zon",
    house: "Huis",
    houseWithCar: "Huis met de auto",
    fromGrid: "Van het net",
    toGrid: "Naar het net",
    from: "Van net",
    back: "Naar net",
    notKnown: "Niet bekend",
    goes: "Zo verdeelt de zon zich",
    goal: { house: "Huis", car: "Auto", battery: "Accu", grid: "Net" },
    today: "Vandaag",
    used: "Verbruikt",
    upTo: (time) => `tot ${time}`,
    day: "Laatste 24 uur",
    perHour: "per uur",
    noDay: "Home Assistant heeft hier nog geen geschiedenis van.",
    along: "Vermogen in de laatste 24 uur. Met de pijltjestoetsen ga je langs de lijn.",
    most: (what, power, time) => `${what}: hoogstens ${power}, rond ${time}.`,
    nowTime: "nu",
    battery: "Thuisaccu",
    level: "Geladen",
    charges: (power) => `Laadt met ${power}`,
    gives: (power) => `Geeft ${power}`,
    atRest: "In rust",
    full: (time) => `Vol rond ${time}`,
    charger: "Laadpaal",
    charging: "Laadt",
    notCharging: "Laadt niet",
    allSun: "alles van de zon",
    partSun: "deels van de zon",
    carLevel: "Auto geladen",
    devices: "Apparaten nu",
    noDevices: "Geen apparaat gebruikt nu veel.",
    periods: "Dag, maand en jaar",
    none: "Er is geen meter om te tonen. Stel energie in bij Home Assistant, of kies sensoren onder Instellingen, Extra's.",
    toExtras: "Naar Extra's",
    failed: "De energie-instellingen van Home Assistant konden niet worden gelezen.",
  },
};
