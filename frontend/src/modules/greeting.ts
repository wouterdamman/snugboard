// The greeting that is the title of Home (contract 3.2, section 3). Pure.
import type { Language } from "../i18n/messages.ts";

/** From midnight, 6, 12 and 18 o'clock, and last while the time is not known. */
const GREETINGS: Readonly<Record<Language, readonly string[]>> = {
  en: ["Good night", "Good morning", "Good afternoon", "Good evening", "Hello"],
  nl: ["Goedenacht", "Goedemorgen", "Goedemiddag", "Goedenavond", "Hallo"],
};

/** A time zone comes from Home Assistant and may be anything: one that nobody knows is that of the device. */
export function inZone(
  language: string,
  zone: unknown,
  options: Intl.DateTimeFormatOptions,
  at: number,
): string {
  try {
    if (typeof zone === "string")
      return new Intl.DateTimeFormat(language, { ...options, timeZone: zone }).format(at);
  } catch {
    // Not a zone.
  }
  return new Intl.DateTimeFormat(language, options).format(at);
}

/** British English writes 00:05 and 17:30: the clock of 24 hours, in both languages. */
export const clockOf = (at: number, zone: unknown): string =>
  inZone("en-GB", zone, { hour: "2-digit", minute: "2-digit" }, at);

/** `at`: the time of Home Assistant, or null while it is not known. */
export const greetingOf = (language: Language, at: number | null, zone: unknown): string =>
  GREETINGS[language][
    at === null ? 4 : Math.floor(Number.parseInt(clockOf(at, zone), 10) / 6)
  ] as string;
