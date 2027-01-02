// The words of the Media page, in both languages: only a home that turned it on fetches them. The type says
// that both languages have every word.
import type { Language } from "../i18n/messages.ts";

export interface MediaWords {
  readonly speakers: string;
  readonly leads: string;
  readonly joined: string;
  readonly apart: string;
  /** The name of the switch of one speaker. */
  readonly joins: (name: string) => string;
  readonly volume: string;
  readonly volumeOf: (name: string) => string;
  readonly willBe: (percent: string) => string;
  readonly withOther: string;
  readonly plays: string;
  readonly silent: string;
  readonly noVolume: string;
  readonly outside: (count: number) => string;
  readonly alone: string;
  readonly none: string;
  readonly off: string;
  readonly noChange: string;
  readonly tvs: string;
  readonly turnOn: string;
  readonly turnOff: string;
  readonly remote: string;
  readonly radio: string;
  readonly pauseAll: string;
  /** Before the names that "Pause all" asked. */
  readonly paused: string;
  /** Before the names that it left alone. */
  readonly asks: string;
}

export const MEDIA_WORDS: Readonly<Record<Language, MediaWords>> = {
  en: {
    speakers: "Speakers",
    leads: "Starts the group",
    joined: "Plays along",
    apart: "Does not play along",
    joins: (name) => `${name} plays along`,
    volume: "Volume",
    volumeOf: (name) => `Volume of ${name}`,
    willBe: (percent) => `will be ${percent}`,
    withOther: "Plays with",
    plays: "Plays something else",
    silent: "Not reporting",
    noVolume: "Does not report a volume",
    outside: (count) =>
      count === 1
        ? "And 1 more speaker that is not on this page"
        : `And ${count} more speakers that are not on this page`,
    alone: "Cannot play along with others",
    none: "There is no speaker or TV in a room here. Under Settings, Extras, somebody can choose what is on this page.",
    off: "Off",
    noChange: "Nothing changed yet",
    tvs: "TV and more",
    turnOn: "Turn on",
    turnOff: "Turn off",
    remote: "Remote",
    radio: "Radio",
    pauseAll: "Pause all",
    paused: "Asked to pause",
    asks: "Not paused, because it asks first",
  },
  nl: {
    speakers: "Speakers",
    leads: "Begint de groep",
    joined: "Speelt mee",
    apart: "Doet niet mee",
    joins: (name) => `${name} speelt mee`,
    volume: "Volume",
    volumeOf: (name) => `Volume van ${name}`,
    willBe: (percent) => `wordt ${percent}`,
    withOther: "Speelt met",
    plays: "Speelt iets anders",
    silent: "Meldt niet",
    noVolume: "Meldt geen volume",
    outside: (count) =>
      count === 1
        ? "En nog 1 speaker die niet op deze pagina staat"
        : `En nog ${count} speakers die niet op deze pagina staan`,
    alone: "Kan niet meespelen met andere",
    none: "Er staat hier geen speaker of tv in een kamer. Onder Instellingen, Extra's, kan iemand kiezen wat er op deze pagina staat.",
    off: "Uit",
    noChange: "Er is nog niets veranderd",
    tvs: "Tv en meer",
    turnOn: "Zet aan",
    turnOff: "Zet uit",
    remote: "Afstandsbediening",
    radio: "Radio",
    pauseAll: "Alles pauzeren",
    paused: "Gevraagd te pauzeren",
    asks: "Niet gepauzeerd, want het vraagt eerst",
  },
};
