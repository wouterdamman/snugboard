// The shape of the words of the interface (contract 1.3, section 10). `en.ts` and `nl.ts` each
// hold one object of this type, so a missing or extra key does not compile. Every text is
// rendered as text, never as markup (threat T18), and none is built from data of the house.
import type { DeliberateActionKey } from "../cards/base/deliberate-actions.ts";
import type { ItemKind } from "../data/kinds.ts";
import type { StateWord } from "../data/state-words.ts";
import type { PageMessages } from "./messages-pages.ts";

export type Language = "en" | "nl";

/** The shared notices of a card (contract 1.3, section 6). */
export type NoticeName = "loading" | "offline" | "stale" | "silent" | "empty";

export interface TileMessages {
  /** A sensor of the room reports motion, occupancy or presence now. */
  readonly inUse: string;
  /** Media plays in the room. */
  readonly playing: string;
  readonly on: (count: number) => string;
  readonly off: string;
  readonly attention: string;
  /** Something that is not open needs a look: unlocked, a vibration, an alarm panel that waits. */
  readonly look: string;
  readonly checkSensor: string;
  readonly alarm: string;
  readonly unavailable: string;
  /** The calm state of a room on old data. */
  readonly notKnown: string;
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
  /** Behind one of the two above, when a light of the room is not for the tile. */
  readonly exceptAsking: string;
}

export interface DialogMessages {
  readonly cancel: string;
  /** Under a name that somebody gave here: a name must not hide what the thing is. */
  readonly nameThere: (name: string) => string;
  /** Says what the step is for. Never claims that it secures or protects anything (threat T06). */
  readonly note: string;
  /** The value of a call with a position, as a line of its own. The number is already formatted. */
  readonly position: (percent: string) => string;
  readonly tilt: (percent: string) => string;
  readonly setTo: (value: string) => string;
}

/** The words of "3 minutes ago", for a browser that has no `Intl.RelativeTimeFormat`. */
export interface RelativeMessages {
  readonly now: string;
  readonly minutes: (count: number, future: boolean) => string;
  readonly hours: (count: number, future: boolean) => string;
  readonly days: (count: number, future: boolean) => string;
  /** A stretch of time on its own, for "at least ...": "45 minutes", "3 hours", "2 days". */
  readonly spanMinutes: (count: number) => string;
  readonly spanHours: (count: number) => string;
  readonly spanDays: (count: number) => string;
}

/** The words of every card of 1.4 to 1.7, grouped per card. Plain, short, nothing that claims "safe". */
export interface CardMessages {
  /** Used by every card. */
  readonly common: {
    readonly sending: string;
    readonly failed: string;
    readonly noAnswer: string;
    /** The thing changed while the person decided, nothing was sent. */
    readonly changed: string;
    /** The step did not open (old data, no connection), nothing was sent. */
    readonly refused: string;
    /** The call was accepted: Home Assistant may still say no. */
    readonly sent: string;
    readonly lastChanged: (when: string) => string;
    /** The state of a lock, a door or a detector while the data is old. */
    readonly notKnown: string;
    /** A button, a scene or the like whose state is `unknown` because nobody used it yet. */
    readonly notUsed: string;
    readonly lastKnown: (state: string) => string;
    /** A device that does not report: a lower bound, never "last changed" (the span is a stretch of time). */
    readonly noReport: (span: string) => string;
    /** The same when the time of Home Assistant is not known: the moment it was last heard from. */
    readonly noReportSince: (when: string) => string;
    /** The label of the history button, with the name of the item. */
    readonly history: (name: string) => string;
    /** What a tap on a line of a list does, for a screen reader. */
    readonly showHistory: string;
    /** What the value of a card does when it is the switch. */
    readonly toggle: (name: string) => string;
    readonly unnamed: string;
    readonly on: string;
    readonly off: string;
    readonly open: string;
    readonly closed: string;
    readonly opening: string;
    readonly closing: string;
    readonly detected: string;
    readonly clear: string;
    readonly turnOn: string;
    readonly turnOff: string;
    readonly percent: (value: string) => string;
    /** The label of the code field of the confirmation, and what an empty one means. */
    readonly code: string;
    readonly codeNote: string;
  };
  readonly light: {
    readonly brightness: string;
    readonly colorTemperature: string;
    readonly kelvin: (value: string) => string;
  };
  readonly lightGroup: {
    readonly count: (on: number, total: number) => string;
    /** Members that say nothing: never counted as off. */
    readonly silentCount: (count: number) => string;
  };
  readonly cover: {
    readonly open: string;
    readonly close: string;
    readonly stop: string;
    readonly position: string;
    readonly partlyOpen: string;
    readonly tilt: string;
    readonly openTilt: string;
    readonly closeTilt: string;
  };
  readonly reading: { readonly temperature: string; readonly humidity: string };
  readonly motion: { readonly detected: string; readonly clear: string };
  readonly climate: {
    readonly current: string;
    readonly target: string;
    readonly low: string;
    readonly high: string;
    readonly raise: string;
    readonly lower: string;
    readonly setTo: (value: string) => string;
    readonly mode: string;
    readonly preset: string;
    readonly presets: Readonly<
      Record<"none" | "eco" | "home" | "away" | "activity" | "boost" | "comfort" | "sleep", string>
    >;
    readonly modes: Readonly<
      Record<"off" | "heat" | "cool" | "heat_cool" | "auto" | "dry" | "fan_only", string>
    >;
    readonly actions: Readonly<
      Record<
        "off" | "idle" | "heating" | "preheating" | "cooling" | "drying" | "fan" | "defrosting",
        string
      >
    >;
  };
  readonly media: {
    readonly play: string;
    readonly pause: string;
    readonly previous: string;
    readonly next: string;
    readonly volume: string;
    readonly mute: string;
    readonly turnOn: string;
    readonly turnOff: string;
    readonly nothingPlaying: string;
    readonly states: Readonly<
      Record<"off" | "on" | "idle" | "playing" | "paused" | "buffering", string>
    >;
  };
  readonly camera: {
    readonly stillPicture: string;
    readonly loadedAt: (time: string) => string;
    readonly newPicture: string;
    readonly noPicture: string;
    readonly states: Readonly<Record<"idle" | "recording" | "streaming", string>>;
  };
  readonly lock: {
    readonly lock: string;
    readonly unlock: string;
    readonly openLatch: string;
    readonly states: Readonly<
      Record<
        "locked" | "unlocked" | "locking" | "unlocking" | "jammed" | "open" | "opening",
        string
      >
    >;
  };
  readonly entry: {
    readonly open: string;
    readonly close: string;
    readonly stop: string;
  };
  readonly alarm: {
    readonly armHome: string;
    readonly armAway: string;
    readonly armNight: string;
    readonly armVacation: string;
    readonly armCustom: string;
    readonly disarm: string;
    readonly modes: Readonly<
      Record<
        | "disarmed"
        | "armed_home"
        | "armed_away"
        | "armed_night"
        | "armed_vacation"
        | "armed_custom_bypass"
        | "pending"
        | "arming"
        | "disarming"
        | "triggered",
        string
      >
    >;
  };
  readonly fan: {
    readonly speed: string;
    readonly oscillation: string;
  };
  readonly vacuum: {
    readonly start: string;
    readonly pause: string;
    readonly stop: string;
    readonly dock: string;
    readonly locate: string;
    readonly battery: (percent: string) => string;
    readonly states: Readonly<
      Record<"cleaning" | "docked" | "idle" | "paused" | "returning" | "error", string>
    >;
  };
  readonly battery: { readonly low: string; readonly notLow: string };
  readonly detector: { readonly detected: string; readonly clear: string };
  readonly fallback: {
    readonly state: string;
    /** The word for a sensor that is no kind of ours (a measurement), in place of "Device". */
    readonly measurement: string;
    /** A button, a scene: the state is when it was last used. */
    readonly lastUsed: (when: string) => string;
    readonly lastEvent: (when: string) => string;
  };
  /** The states that Home Assistant defines for the entities of the fallback card, in our words. */
  readonly states: Readonly<Record<StateWord, string>>;
  /** The history pop-up (1.7). */
  readonly history: {
    readonly title: (name: string) => string;
    readonly close: string;
    readonly period: string;
    readonly hours24: string;
    readonly days7: string;
    readonly days30: string;
    readonly loading: string;
    readonly noConnection: string;
    readonly failed: string;
    readonly retry: string;
    readonly noData: string;
    /** The time of Home Assistant is not known: the period ends at the newest change we have. */
    readonly timeUnknown: string;
    readonly dataFrom: (when: string) => string;
    readonly average: string;
    readonly highest: string;
    readonly lowest: string;
    readonly atTime: (when: string) => string;
    readonly changes: string;
    readonly time: string;
    readonly state: string;
    readonly duration: string;
    readonly leftOut: (count: number) => string;
    readonly gap: string;
    readonly summary: (low: string, high: string) => string;
    readonly value: string;
    readonly averagesNote: string;
    /** A state that is not one of the states that Home Assistant defines for the kind. */
    readonly other: string;
    readonly changeCount: (count: number) => string;
    /** A stretch of the period in which a number has no data, at most three are listed. */
    readonly noDataFromTo: (from: string, to: string) => string;
    readonly moreGaps: (count: number) => string;
    /** The zone that days start in, said only when it is not the zone of this device. */
    readonly zoneNote: (zone: string) => string;
    readonly daysLong: (count: number) => string;
    readonly hoursLong: (count: number) => string;
    readonly minutesLong: (count: number) => string;
    readonly underMinute: string;
  };
}

/** A file of our own code that does not arrive: no connection, or a new version since the page opened. */
export interface LoadMessages {
  readonly failed: string;
  readonly retry: string;
  readonly reload: string;
}

/** The navigation and the titles of the pages: the shell draws them before a page has arrived. */
export interface ShellMessages {
  /** The name of the navigation for a screen reader. */
  readonly navigation: string;
  readonly home: string;
  readonly lamps: string;
  readonly climate: string;
  readonly media: string;
  readonly security: string;
  /** Things that are in no room. */
  readonly loose: string;
  readonly looseCount: (count: number) => string;
  /** Opens the menu of Home Assistant. */
  readonly menu: string;
  readonly back: string;
  /** Said after the word "Security" in the navigation. */
  readonly attention: string;
  readonly roomNotFound: string;
  readonly pageNotFound: string;
  readonly toHome: string;
  readonly otherRooms: string;
  readonly rooms: string;
  readonly noRooms: string;
  readonly noRoomsHelp: string;
  readonly allHidden: string;
  /** The gear, and the title of its page. */
  readonly look: string;
  /** The pencil. */
  readonly edit: string;
}

/** The words that the first screen needs. They are in the first load, so keep them few. */
export interface FirstMessages {
  readonly tile: TileMessages;
  readonly notice: Readonly<Record<NoticeName, string>>;
  readonly load: LoadMessages;
  readonly shell: ShellMessages;
}

/** Every word. Fetched together with the cards. */
export interface Messages extends FirstMessages {
  /** The kind of a thing, in our own words, for the dialog. Never taken from a name. */
  readonly kind: Readonly<Record<ItemKind, string>>;
  /** What the dialog and its confirm control say, per confirmable action. */
  readonly actions: Readonly<Record<DeliberateActionKey, string>>;
  readonly dialog: DialogMessages;
  readonly relative: RelativeMessages;
  /** The words of the cards of 1.4 to 1.7. */
  readonly cards: CardMessages;
  /** The words of the pages besides the home. */
  readonly pages: PageMessages;
}
