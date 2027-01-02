// The words of the slider of a group, in both languages. Home fetches them too, without the rest of the Media page.
import type { Language } from "../i18n/messages.ts";

export interface GroupWords {
  readonly group: string;
  readonly muted: string;
  readonly soundOn: string;
  readonly soundOnOf: (name: string) => string;
  /** Before the names that the slider of the group does not move. */
  readonly without: string;
  readonly nowJoined: string;
  readonly nowApart: string;
  readonly failed: string;
}

export const GROUP_WORDS: Readonly<Record<Language, GroupWords>> = {
  en: {
    group: "Whole group",
    muted: "Muted",
    soundOn: "Sound on",
    soundOnOf: (name) => `Sound on: ${name}`,
    without: "Without",
    nowJoined: "plays along",
    nowApart: "no longer plays along",
    failed: "Did not change",
  },
  nl: {
    group: "Hele groep",
    muted: "Gedempt",
    soundOn: "Geluid aan",
    soundOnOf: (name) => `Geluid aan: ${name}`,
    without: "Zonder",
    nowJoined: "speelt mee",
    nowApart: "speelt niet meer mee",
    failed: "Niet veranderd",
  },
};
