// The words of the invitation to the setup. In both languages in one file: it comes with the invitation,
// which nobody sees after the questions were answered or skipped.
import type { SetupOpen } from "../home/types.ts";
import type { Language } from "./messages.ts";

export interface InviteWords {
  readonly title: string;
  readonly text: Readonly<Record<SetupOpen, string>>;
  readonly start: string;
  readonly later: string;
  readonly failed: string;
}

export const INVITE_WORDS: Readonly<Record<Language, InviteWords>> = {
  en: {
    title: "Make it yours",
    text: {
      all: "A few short questions: first about you, then about the house and what opens a door. You find them later behind the gear too.",
      house:
        "A few short questions about the house, such as what opens a door. You find them later behind the gear too.",
      user: "Two short questions about you: what is easy for you, and your language. You find them later behind the gear too.",
    },
    start: "Start",
    later: "Not now",
    failed: "That did not work. Try again later.",
  },
  nl: {
    title: "Maak er jouw dashboard van",
    text: {
      all: "Een paar korte vragen: eerst over jou, dan over het huis en wat er een deur opent. Je vindt ze later ook onder het tandwiel.",
      house:
        "Een paar korte vragen over het huis, zoals wat er een deur opent. Je vindt ze later ook onder het tandwiel.",
      user: "Twee korte vragen over jou: wat je prettig vindt en welke taal je wilt. Je vindt ze later ook onder het tandwiel.",
    },
    start: "Begin",
    later: "Niet nu",
    failed: "Dat is niet gelukt. Probeer het later nog eens.",
  },
};
