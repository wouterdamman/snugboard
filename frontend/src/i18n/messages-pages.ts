// The shape of the words of the pages (contract 1.9). `en-pages.ts` and `nl-pages.ts` each hold one
// object of this type, so a missing or extra key does not compile. Every text is rendered as text,
// never as markup, and none is built from data of the house. Each page owns one key; the line on
// the home has its own key and its own small files, because the first load must stay small.
import type { SecurityGroup } from "../data/security.ts";

/** The line about security on the home. In the first load, so it has no other words. */
export interface SecurityStripMessages {
  /** Before the names of what gives an alarm, and of what is open, unlocked or active. */
  readonly alarmNames: string;
  readonly openNames: string;
  readonly silent: (count: number) => string;
}

/**
 * The line about security on top of the security page. It never says that something is safe or secure:
 * calm is said only when every item is calm.
 */
export interface SecurityLineMessages {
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
  readonly line: SecurityLineMessages;
  /** What an administrator took off the page. */
  readonly leftOut: (count: number) => string;
  /** The button to the safety settings, for an administrator. */
  readonly settings: string;
  /** The safety settings were damaged. The second sentence is for who cannot save them. */
  readonly lost: string;
  readonly lostAsk: string;
  /** They were damaged and came back from a copy of this moment. */
  readonly copy: (when: string) => string;
  readonly copyAsk: string;
  readonly groups: Readonly<Record<SecurityGroup, string>>;
  readonly attention: string;
  /** Shown when the house has none of these things. */
  readonly empty: string;
  /** Calm items that are hidden or technical: counted, not drawn. */
  readonly hiddenCalm: (count: number) => string;
}

/** The words of the room, lamps and climate pages. */
export interface PageWords {
  readonly groups: Readonly<
    Record<
      "attention" | "lights" | "climate" | "covers" | "media" | "entries" | "devices" | "readings",
      string
    >
  >;
  readonly emptyRoom: string;
  readonly noLamps: string;
  readonly noClimate: string;
  /** The lamps that are on, of the ones that are there. */
  readonly on: (on: number, total: number) => string;
  readonly silent: (count: number) => string;
  readonly noRoom: string;
  readonly thermostats: string;
  readonly room: string;
}

export interface PageMessages {
  readonly rooms: PageWords;
  readonly security: SecurityPageMessages;
}
