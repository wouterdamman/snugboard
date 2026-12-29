// Which words to use. English and Dutch; anything else is English (contract 1.3, section 10).
import { en } from "./en.ts";
import type { Language, Messages } from "./messages.ts";
import { nl } from "./nl.ts";

export type { Language, Messages } from "./messages.ts";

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

const ALL: Readonly<Record<Language, Messages>> = { en, nl };

export function messagesFor(language: unknown): Messages {
  return ALL[languageOf(language)];
}
