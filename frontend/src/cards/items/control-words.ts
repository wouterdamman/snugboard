// The words of the control card, in both languages: they are few, and only a home that chose a control
// fetches them. A test looks that both languages have every word.
import type { Language } from "../../i18n/messages.ts";

export interface ControlWords {
  readonly run: string;
  readonly stop: string;
  readonly running: string;
  readonly ready: string;
  readonly use: string;
  readonly press: string;
  readonly sent: string;
  readonly lower: string;
  readonly raise: string;
  readonly setTo: (value: string) => string;
  readonly between: (min: string, max: string) => string;
  /** A choice whose value is none of its options. */
  readonly noChoice: string;
  /** An option that has nothing that can be shown. */
  readonly unnamed: string;
}

export const CONTROL_WORDS: Readonly<Record<Language, ControlWords>> = {
  en: {
    run: "Start",
    stop: "Stop",
    running: "Running",
    ready: "Not running",
    use: "Activate",
    press: "Press",
    sent: "Sent. Home Assistant took it.",
    lower: "Lower",
    raise: "Higher",
    setTo: (value) => `Set to ${value}`,
    between: (min, max) => `Type a number from ${min} to ${max}.`,
    noChoice: "Nothing chosen",
    unnamed: "Without a name",
  },
  nl: {
    run: "Start",
    stop: "Stop",
    running: "Bezig",
    ready: "Niet bezig",
    use: "Activeer",
    press: "Druk",
    sent: "Verstuurd. Home Assistant heeft het ontvangen.",
    lower: "Lager",
    raise: "Hoger",
    setTo: (value) => `Zet op ${value}`,
    between: (min, max) => `Typ een getal van ${min} tot ${max}.`,
    noChoice: "Niets gekozen",
    unnamed: "Zonder naam",
  },
};
