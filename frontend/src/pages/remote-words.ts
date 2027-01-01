// The words of the remote, in both languages: they are few, and only a home that chose a TV fetches them.
// A test looks that both languages have every word.
import type { RemoteKey } from "../home/remote-data.ts";
import type { Language } from "../i18n/messages.ts";

export interface RemoteWords {
  readonly keys: Readonly<Record<RemoteKey, string>>;
  readonly arrows: string;
  readonly ways: string;
  readonly volume: string;
  readonly louder: string;
  readonly softer: string;
  readonly mute: string;
  readonly on: string;
  readonly off: string;
  readonly volumeIs: (percent: string) => string;
  readonly muted: string;
  readonly turnOn: string;
  readonly turnOff: string;
  readonly source: string;
  readonly app: string;
  readonly noChoice: string;
  readonly unnamed: string;
  readonly isOff: string;
  readonly silent: string;
  /** The TV or its remote is on the list "Ask first". */
  readonly asks: string;
  /** Chosen, but there is no remote that we know. */
  readonly noRemote: string;
  readonly failed: string;
  readonly unknown: string;
}

export const REMOTE_WORDS: Readonly<Record<Language, RemoteWords>> = {
  en: {
    keys: {
      up: "Up",
      down: "Down",
      left: "Left",
      right: "Right",
      ok: "OK",
      back: "Back",
      home: "Home screen of the TV",
    },
    arrows: "Arrows",
    ways: "Back and home",
    volume: "Volume",
    louder: "Louder",
    softer: "Softer",
    mute: "Mute",
    on: "On",
    off: "Off",
    volumeIs: (percent) => `Volume ${percent}`,
    muted: "Muted",
    turnOn: "Turn on",
    turnOff: "Turn off",
    source: "Source",
    app: "App",
    noChoice: "Nothing chosen",
    unnamed: "Without a name",
    isOff: "The TV is off. Turn it on to use the keys.",
    silent: "The TV does not report, so the keys do nothing now.",
    asks: "This TV is on the list “Ask first” under Security. Then it has no remote here: it would ask at every key.",
    noRemote: "Home Assistant has no remote for this TV that Snugboard knows.",
    failed: "That did not work.",
    unknown: "No answer. It is not known whether it worked.",
  },
  nl: {
    keys: {
      up: "Omhoog",
      down: "Omlaag",
      left: "Links",
      right: "Rechts",
      ok: "OK",
      back: "Terug",
      home: "Startscherm van de tv",
    },
    arrows: "Pijlen",
    ways: "Terug en startscherm",
    volume: "Volume",
    louder: "Harder",
    softer: "Zachter",
    mute: "Dempen",
    on: "Aan",
    off: "Uit",
    volumeIs: (percent) => `Volume ${percent}`,
    muted: "Gedempt",
    turnOn: "Zet aan",
    turnOff: "Zet uit",
    source: "Bron",
    app: "App",
    noChoice: "Niets gekozen",
    unnamed: "Zonder naam",
    isOff: "De tv staat uit. Zet hem aan om de knoppen te gebruiken.",
    silent: "De tv meldt niets, dus de knoppen doen nu niets.",
    asks: "Deze tv staat bij Beveiliging in de lijst “Eerst vragen”. Dan is er hier geen afstandsbediening: die zou bij elke knop vragen.",
    noRemote: "Home Assistant heeft voor deze tv geen afstandsbediening die Snugboard kent.",
    failed: "Dat is niet gelukt.",
    unknown: "Geen antwoord. Het is niet bekend of het gelukt is.",
  },
};
