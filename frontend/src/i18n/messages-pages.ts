// The shape of the words of the pages (contract 1.9). `en-pages.ts` and `nl-pages.ts` each hold one
// object of this type, so a missing or extra key does not compile. Every text is rendered as text,
// never as markup, and none is built from data of the house. Each page owns one key; the line on
// the home has its own key and its own small files, because the first load must stay small.
import type { SecurityGroup } from "../data/security.ts";
import { enPages } from "./en-pages.ts";
import { languageOf } from "./first.ts";
import type { Language } from "./messages.ts";
import { nlPages } from "./nl-pages.ts";

/**
 * The line about security, on the home and on top of the security page. It never says that
 * something is safe or secure: calm is said only when every item is calm.
 */
export interface SecurityLineMessages {
  /** On the home, before the names of what gives an alarm, and of what is open, unlocked or active. */
  readonly alarmNames: string;
  readonly openNames: string;
  readonly loading: string;
  /** A house without such things. */
  readonly none: string;
  readonly alarm: (count: number) => string;
  readonly open: (count: number) => string;
  readonly silent: (count: number) => string;
  /** Old data: what was calm is not known now. */
  readonly unsure: (count: number) => string;
  /** Every item reports a calm state. The count is how many report. */
  readonly calm: (count: number) => string;
}

export interface SecurityPageMessages {
  readonly groups: Readonly<Record<SecurityGroup, string>>;
  readonly attention: string;
  /** Shown when the house has none of these things. */
  readonly empty: string;
  /** Calm items that are hidden or technical: counted, not drawn. */
  readonly hiddenCalm: (count: number) => string;
}

export interface PageMessages {
  readonly security: SecurityPageMessages;
  readonly homeSecurity: SecurityLineMessages;
}

const ALL: Readonly<Record<Language, PageMessages>> = { en: enPages, nl: nlPages };

export function pageMessagesFor(language: unknown): PageMessages {
  return ALL[languageOf(language)];
}
