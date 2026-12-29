// The shape of the words of the interface (contract 1.3, section 10). `en.ts` and `nl.ts` each
// hold one object of this type, so a missing or extra key does not compile. Every text is
// rendered as text, never as markup (threat T18), and none is built from data of the house.
import type { DeliberateActionKey } from "../cards/base/deliberate-actions.ts";
import type { ItemKind } from "../data/kinds.ts";

export type Language = "en" | "nl";

/** The shared notices of a card (contract 1.3, section 6). */
export type NoticeName = "loading" | "offline" | "stale" | "silent" | "empty";

export interface TileMessages {
  readonly on: (count: number) => string;
  readonly off: string;
  readonly attention: string;
  readonly checkSensor: string;
  readonly alarm: string;
  readonly unavailable: string;
  readonly loading: string;
  readonly empty: string;
  readonly stale: string;
  readonly offline: string;
  readonly unnamed: string;
  readonly failed: string;
  /** Some lights did not switch: short for the tile, long for a screen reader. */
  readonly failedSome: (failed: number, total: number) => string;
  readonly failedSomeLong: (failed: number, total: number) => string;
  /** Calls without an answer: the light may have switched, so this never says "failed". */
  readonly noAnswer: string;
  readonly noAnswerLong: (unknown: number, total: number) => string;
  /** Lights that are unavailable got no call: short for the tile, long for a screen reader. */
  readonly lightsUnavailable: (count: number) => string;
  readonly lightsUnavailableLong: (count: number) => string;
  /** The label of the lamp button when no light of the room can be switched. */
  readonly noLights: (room: string) => string;
  /** Shown from the tap on the lamp until every light answered. */
  readonly switching: string;
  /** Only for a screen reader, which would otherwise read a dash and a bare percentage. */
  readonly noTemperature: string;
  readonly humidity: string;
  /** The label of the lamp button: what it does, with the room name. */
  readonly lightsOff: (room: string) => string;
  readonly lightsOn: (room: string) => string;
}

export interface DialogMessages {
  readonly cancel: string;
  /** Says what the step is for. Never claims that it secures or protects anything (threat T06). */
  readonly note: string;
  /** The value of a call with a position, as a line of its own. The number is already formatted. */
  readonly position: (percent: string) => string;
  readonly tilt: (percent: string) => string;
}

/** The words of "3 minutes ago", for a browser that has no `Intl.RelativeTimeFormat`. */
export interface RelativeMessages {
  readonly now: string;
  readonly minutes: (count: number, future: boolean) => string;
  readonly hours: (count: number, future: boolean) => string;
  readonly days: (count: number, future: boolean) => string;
}

export interface Messages {
  readonly tile: TileMessages;
  readonly notice: Readonly<Record<NoticeName, string>>;
  /** The kind of a thing, in our own words, for the dialog. Never taken from a name. */
  readonly kind: Readonly<Record<ItemKind, string>>;
  /** What the dialog and its confirm control say, per confirmable action. */
  readonly actions: Readonly<Record<DeliberateActionKey, string>>;
  readonly dialog: DialogMessages;
  readonly relative: RelativeMessages;
}
