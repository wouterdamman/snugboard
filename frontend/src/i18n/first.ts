// The words of the first screen, in English and Dutch. Code that is in the first load imports this
// file; `index.ts` has every word and comes with the cards (a build check guards that).
import { enFirst } from "./en-first.ts";
import type { FirstMessages, Language } from "./messages.ts";
import { nlFirst } from "./nl-first.ts";

export const LANGUAGES: readonly Language[] = ["en", "nl"];

/**
 * The language of a value that may be anything: a `lang` of the page, a setting, hostile data.
 * "nl", "nl-NL" and " NL " are Dutch; every other value, also one that is not a text, is English.
 */
export function languageOf(value: unknown): Language {
  if (typeof value !== "string") return "en";
  const primary = value.trim().toLowerCase().split(/[-_]/, 1)[0];
  return primary === "nl" ? "nl" : "en";
}

const FIRST: Readonly<Record<Language, FirstMessages>> = { en: enFirst, nl: nlFirst };

export function firstMessagesFor(language: unknown): FirstMessages {
  return FIRST[languageOf(language)];
}
