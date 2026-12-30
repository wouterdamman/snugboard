// The words of the invitation to the setup. In both languages in one file: it comes with the invitation,
// which nobody sees after the questions were answered or skipped.
import type { Language } from "./messages.ts";

export interface InviteWords {
  readonly title: string;
  /** By the first question: about the house, or only about the person. */
  readonly text: { readonly safety: string; readonly user: string };
  readonly start: string;
  readonly later: string;
  readonly failed: string;
}

export const INVITE_WORDS: Readonly<Record<Language, InviteWords>> = {
  en: {
    title: "Make it yours",
    text: {
      safety:
        "Three short questions, first about the house. You find them later behind the gear too.",
      user: "One short question about what is easy for you. You find it later behind the gear too.",
    },
    start: "Start",
    later: "Not now",
    failed: "That did not work. Try again later.",
  },
  nl: {
    title: "Maak het van jou",
    text: {
      safety: "Drie korte vragen, eerst over het huis. Je vindt ze later ook achter het tandwiel.",
      user: "Eén korte vraag over wat voor jou makkelijk is. Je vindt die later ook achter het tandwiel.",
    },
    start: "Begin",
    later: "Niet nu",
    failed: "Dat is niet gelukt. Probeer het later nog eens.",
  },
};
