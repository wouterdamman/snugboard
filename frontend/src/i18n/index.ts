// Every word of the interface; the first screen uses `first.ts`. English and Dutch; anything else is English (contract 1.3, section 10).
import { en } from "./en.ts";
import { languageOf } from "./first.ts";
import type { Language, Messages } from "./messages.ts";
import { nl } from "./nl.ts";

export { LANGUAGES, languageOf } from "./first.ts";
export type { Language, Messages } from "./messages.ts";

const ALL: Readonly<Record<Language, Messages>> = { en, nl };

export function messagesFor(language: unknown): Messages {
  return ALL[languageOf(language)];
}
