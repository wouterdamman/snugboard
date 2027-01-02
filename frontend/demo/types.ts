// Contract of the demo house, see docs/contracts/0.1-interfaces.md section 3.
// Types only.
import type {
  Area,
  Device,
  Entity,
  Floor,
  HistoryRequest,
  HistoryResult,
} from "../src/home/types.ts";

export type DemoHouseId = "default" | "small" | "empty" | "huge" | "hostile" | "family";

/**
 * How the fake connection behaves.
 * - normal: connected within 100 ms, actions and history answer within 100 ms.
 * - slow: the first data arrives after 3 s (freshness "loading" until then),
 *   an action takes 1.5 s, history takes 2 s.
 * - offline: never connects. Connection "offline", freshness "loading", every
 *   call and every history request rejects with "not_connected".
 * - dropping: connected, then drops after 8 s of live data: "reconnecting"
 *   for 5 s (freshness "stale"), then live again for 20 s, and so on.
 * The numbers are the contract of 0.5.5. A test uses a `Clock` and never waits.
 */
export type DemoNetwork = "normal" | "slow" | "offline" | "dropping";

export type DemoTheme = "black" | "grey" | "white" | "pastel";
export type DemoLanguage = "en" | "nl";
/**
 * The first view is the room tiles; `?view=list` is the plain list of every name; `?view=cards` shows
 * every card of the house, grouped by kind.
 */
export type DemoView = "tiles" | "list" | "cards";

/** The screen choice of the page: `auto` follows the width. It is never stored by the demo. */
export type DemoScreen = "auto" | "phone" | "tablet" | "desktop";

/** The address: `?house=huge&network=slow&theme=black&lang=nl&screen=tablet`. */
/**
 * Settings to look at: none, a new order with a hidden room, every room hidden, safety settings, a changed room,
 * safety settings that never arrive, the modules of Home, controls on Home and in the first room,
 * or TVs with a remote.
 */
export type DemoSettings =
  | "none"
  | "example"
  | "hidden"
  | "safety"
  | "unread"
  | "lost"
  | "copy"
  | "room"
  | "new"
  | "modules"
  | "controls"
  | "remote"
  | "media"
  // One for each kind of home of contract 3.3d (energy.ts).
  | "energy"
  | "energy-grid"
  | "energy-meters"
  | "energy-sun"
  | "energy-battery"
  | "energy-own"
  | "energy-silent"
  | "energy-none";

/**
 * How the first save goes: it works, somebody else saved just before, no answer came although it was
 * saved, too many saves, or a full disk. The next save works.
 */
export type DemoSaves = "work" | "conflict" | "silent" | "fast" | "disk";

export interface DemoParams {
  readonly house: DemoHouseId;
  readonly network: DemoNetwork;
  readonly theme: DemoTheme;
  readonly lang: DemoLanguage;
  readonly view: DemoView;
  readonly screen: DemoScreen;
  readonly settings: DemoSettings;
  readonly saves: DemoSaves;
}

/**
 * An invented house. The same `id` and `seed` always give the same house.
 * Entities carry their first state. `history` answers from the same seed and
 * is a pure function of the request and `now`, so the same request gives the
 * same answer.
 */
export interface DemoHouse {
  readonly id: DemoHouseId;
  readonly seed: number;
  readonly floors: readonly Floor[];
  readonly areas: readonly Area[];
  readonly devices: readonly Device[];
  readonly entities: readonly Entity[];
  /** Missing: the zone of the browser. */
  readonly timeZone?: string;
  readonly energy?: DemoEnergy;
  history(request: HistoryRequest, now: number): HistoryResult;
}

/** The meters of a demo house (energy.ts). */
export interface DemoEnergy {
  /** What the energy settings of Home Assistant say. Null: nobody set it up. */
  readonly prefs: unknown;
  /** The power of a meter at a moment. Null: this house does not have it. */
  kw(id: string, at: number): number | null;
}

/** Time for the demo source, so that tests can control it. */
export type { Clock } from "../src/home/types.ts";
