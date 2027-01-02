// The words of the part Energy on the page Extras, in both languages (docs/contracts/3.3d-energy.md, section 2).
import type { Language } from "../i18n/messages.ts";
import type { ChargerKey, SideName } from "../modules/energy-options.ts";

export interface EnergyEditWords {
  readonly intro: string;
  readonly reading: string;
  readonly failed: string;
  readonly parts: Readonly<Record<SideName, { readonly title: string; readonly text: string }>>;
  readonly ofHome: string;
  readonly chosen: string;
  readonly nothing: string;
  /** The meter is known, its power is not. */
  readonly noPower: string;
  readonly now: {
    readonly fromGrid: (power: string) => string;
    readonly toGrid: (power: string) => string;
    readonly nothing: string;
    readonly charges: (power: string) => string;
    readonly gives: (power: string) => string;
    readonly sun: (power: string) => string;
    readonly house: (power: string) => string;
    readonly houseApart: (power: string, car: string) => string;
    readonly car: (power: string) => string;
    readonly silent: string;
  };
  readonly turn: string;
  readonly turnNote: string;
  readonly turned: string;
  readonly level: string;
  readonly carCounts: string;
  readonly carCountsNote: string;
  readonly charger: string;
  readonly chargerText: string;
  readonly chargerParts: Readonly<Record<ChargerKey, string>>;
  readonly devices: string;
  readonly devicesText: string;
  readonly noSensors: string;
  readonly noThings: string;
  readonly full: (most: number) => string;
  readonly gone: string;
  readonly noRoom: string;
}

export const ENERGY_EDIT_WORDS: Readonly<Record<Language, EnergyEditWords>> = {
  en: {
    intro:
      "Snugboard reads the energy settings of Home Assistant first. Only what is missing there, or what you want differently, has to be chosen here.",
    reading: "Reading the energy settings of Home Assistant.",
    failed: "The energy settings of Home Assistant could not be read. What you choose here works.",
    parts: {
      grid: {
        title: "Grid",
        text: "The power sensor of the meter. One sensor that counts both ways, or two: first what you take, then what you give back.",
      },
      solar: { title: "Sun", text: "The power sensor of the solar panels." },
      battery: {
        title: "Home battery",
        text: "The power sensor of the battery. One sensor that counts both ways, or two: first what comes out, then what goes in.",
      },
      home: {
        title: "Meter of the whole house",
        text: "Only when there is one. Otherwise Snugboard works it out from the grid, the sun and the battery.",
      },
    },
    ofHome: "From the energy page of Home Assistant",
    chosen: "Chosen here",
    nothing: "Nothing",
    noPower:
      "Home Assistant knows how much this meter counts, but not what it does now. Choose a power sensor to see that.",
    now: {
      fromGrid: (power) => `Now: ${power} from the grid.`,
      toGrid: (power) => `Now: ${power} to the grid.`,
      nothing: "Now: nothing.",
      charges: (power) => `Now: the battery charges with ${power}.`,
      gives: (power) => `Now: the battery gives ${power}.`,
      sun: (power) => `Now: the sun makes ${power}.`,
      house: (power) => `Now: the house uses ${power}.`,
      houseApart: (power, car) =>
        `Now: the house uses ${power}, and the car ${car} apart from that.`,
      car: (power) => `Now: the charger uses ${power}.`,
      silent: "Now: it does not report.",
    },
    turn: "Turn round",
    turnNote:
      "Does this say the opposite of what happens? Then turn it round. The energy page of Home Assistant does not change.",
    turned: "Turned round.",
    level: "How full is the battery?",
    carCounts: "The car is in this meter",
    carCountsNote:
      "Turn this off when the charger has a connection of its own that this meter does not see.",
    charger: "Charger",
    chargerText:
      "Each of these can be left out. Snugboard knows no brands: it shows what you choose.",
    chargerParts: {
      charger_power: "With how much does it charge?",
      charger_car: "How full is the car?",
      charger_state: "What does the charger say?",
      charger_mode: "With what do you choose how it charges?",
      charger_limit: "With what do you set the limit?",
    },
    devices: "Devices",
    devicesText:
      "Without a choice: the devices of Home Assistant that have a power sensor. The page shows the ones that use the most now.",
    noSensors: "There is no power sensor in this home.",
    noThings: "There is nothing in this home that fits here.",
    full: (most) =>
      most === 1 ? "One is enough here." : `At most ${most} fit here. Take one out first.`,
    gone: "Not in Home Assistant now",
    noRoom: "No room",
  },
  nl: {
    intro:
      "Snugboard leest eerst de energie-instellingen van Home Assistant. Alleen wat daar ontbreekt, of wat je anders wilt, kies je hier.",
    reading: "De energie-instellingen van Home Assistant worden gelezen.",
    failed:
      "De energie-instellingen van Home Assistant konden niet worden gelezen. Wat je hier kiest, werkt wel.",
    parts: {
      grid: {
        title: "Net",
        text: "De vermogenssensor van de meter. Eén sensor die beide kanten op telt, of twee: eerst wat je afneemt, dan wat je teruggeeft.",
      },
      solar: { title: "Zon", text: "De vermogenssensor van de zonnepanelen." },
      battery: {
        title: "Thuisaccu",
        text: "De vermogenssensor van de accu. Eén sensor die beide kanten op telt, of twee: eerst wat eruit komt, dan wat erin gaat.",
      },
      home: {
        title: "Meter van het hele huis",
        text: "Alleen als die er is. Anders rekent Snugboard het uit met het net, de zon en de accu.",
      },
    },
    ofHome: "Van de energiepagina van Home Assistant",
    chosen: "Hier gekozen",
    nothing: "Niets",
    noPower:
      "Home Assistant weet hoeveel deze meter telt, maar niet wat hij nu doet. Kies een vermogenssensor om dat te zien.",
    now: {
      fromGrid: (power) => `Nu: ${power} van het net.`,
      toGrid: (power) => `Nu: ${power} naar het net.`,
      nothing: "Nu: niets.",
      charges: (power) => `Nu: de accu laadt met ${power}.`,
      gives: (power) => `Nu: de accu geeft ${power}.`,
      sun: (power) => `Nu: de zon maakt ${power}.`,
      house: (power) => `Nu: het huis gebruikt ${power}.`,
      houseApart: (power, car) => `Nu: het huis gebruikt ${power}, en de auto daarnaast ${car}.`,
      car: (power) => `Nu: de laadpaal gebruikt ${power}.`,
      silent: "Nu: meldt niet.",
    },
    turn: "Omdraaien",
    turnNote:
      "Staat hier het omgekeerde van wat er gebeurt? Draai het dan om. De energiepagina van Home Assistant verandert niet mee.",
    turned: "Omgedraaid.",
    level: "Hoe vol is de accu?",
    carCounts: "De auto zit in deze meter",
    carCountsNote:
      "Zet dit uit als de laadpaal een eigen aansluiting heeft die deze meter niet ziet.",
    charger: "Laadpaal",
    chargerText:
      "Elk van deze mag je weglaten. Snugboard kent geen merken: het toont wat je kiest.",
    chargerParts: {
      charger_power: "Met hoeveel laadt hij?",
      charger_car: "Hoe vol is de auto?",
      charger_state: "Wat zegt de laadpaal?",
      charger_mode: "Waarmee kies je hoe hij laadt?",
      charger_limit: "Waarmee stel je de grens in?",
    },
    devices: "Apparaten",
    devicesText:
      "Zonder keuze: de apparaten van Home Assistant die een vermogenssensor hebben. De pagina toont wat nu het meeste gebruikt.",
    noSensors: "Er is geen vermogenssensor in dit huis.",
    noThings: "Er is niets in dit huis dat hier past.",
    full: (most) =>
      most === 1
        ? "Eén is hier genoeg."
        : `Hier passen er hoogstens ${most}. Haal er eerst een weg.`,
    gone: "Nu niet in Home Assistant",
    noRoom: "Geen kamer",
  },
};
