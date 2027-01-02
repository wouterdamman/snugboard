// The words of a tablet at rest, in both languages: only a device that rests fetches them.
import type { ItemKind } from "../data/kinds.ts";
import type { Language } from "../i18n/messages.ts";

export interface RestWords {
  readonly home: string;
  readonly toSecurity: string;
  readonly alarm: string;
  /** What is there, the largest word of an alarm. Another alarm is only called that. */
  readonly danger: Partial<Readonly<Record<ItemKind, string>>>;
  readonly inside: (degrees: string) => string;
  readonly began: (time: string) => string;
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
    danger: {
      smoke: "Smoke",
      co: "Carbon monoxide",
      gas: "Gas",
      heat: "Heat",
      water_leak: "Water",
    },
    inside: (degrees) => `${degrees} inside`,
    began: (time) => `since ${time}`,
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
    danger: { smoke: "Rook", co: "Koolmonoxide", gas: "Gas", heat: "Hitte", water_leak: "Water" },
    inside: (degrees) => `${degrees} binnen`,
    began: (time) => `sinds ${time}`,
    ended: (what, from, until) => `${what}, van ${from} tot ${until}`,
    offline: (time) => `Geen verbinding sinds ${time}`,
    offlineNow: "Geen verbinding",
    old: "Dit kan veranderd zijn.",
    silent: "Hij meldt niets meer.",
    more: (count) => `en nog ${count}`,
  },
};
