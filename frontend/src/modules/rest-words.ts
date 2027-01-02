// The words of a tablet at rest, in both languages: only a device that rests fetches them.
import type { Language } from "../i18n/messages.ts";

export interface RestWords {
  readonly home: string;
  readonly toSecurity: string;
  readonly alarm: string;
  readonly inside: (degrees: string) => string;
  readonly since: (time: string) => string;
  readonly ended: (what: string, from: string, until: string) => string;
  readonly offline: (time: string) => string;
  /** When nobody knows the time. */
  readonly offlineNow: string;
  /** Under an alarm: what stands there is not of now. */
  readonly old: string;
  /** Under an alarm of a thing that says nothing since. */
  readonly silent: string;
  readonly more: (count: number) => string;
}

export const REST_WORDS: Readonly<Record<Language, RestWords>> = {
  en: {
    home: "Back to Home",
    toSecurity: "Go to Security",
    alarm: "Alarm",
    inside: (degrees) => `${degrees} inside`,
    since: (time) => `since ${time}`,
    ended: (what, from, until) => `${what}, from ${from} to ${until}`,
    offline: (time) => `No connection since ${time}`,
    offlineNow: "No connection",
    old: "This can have changed.",
    silent: "It does not report any more.",
    more: (count) => `and ${count} more`,
  },
  nl: {
    home: "Terug naar Thuis",
    toSecurity: "Naar Beveiliging",
    alarm: "Alarm",
    inside: (degrees) => `${degrees} binnen`,
    since: (time) => `sinds ${time}`,
    ended: (what, from, until) => `${what}, van ${from} tot ${until}`,
    offline: (time) => `Geen verbinding sinds ${time}`,
    offlineNow: "Geen verbinding",
    old: "Dit kan veranderd zijn.",
    silent: "Hij meldt niets meer.",
    more: (count) => `en nog ${count}`,
  },
};
