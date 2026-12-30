// Every word of the interface; the first screen uses `first.ts`. English and Dutch; anything else is
// English (contract 1.3, section 10). Only the words of one language are fetched, see `words.ts`.
import type { Messages } from "./messages.ts";
import { wordsOf } from "./words.ts";

export { LANGUAGES, languageOf } from "./first.ts";
export type { Language, Messages } from "./messages.ts";

export function messagesFor(language: unknown): Messages {
  return wordsOf("pages", language);
}
