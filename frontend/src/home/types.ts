// Contract of HomeSource, see docs/contracts/0.1-interfaces.md section 3.
// Types only. Every string that comes from Home Assistant (names, states,
// attributes, ids) is hostile input: never insert it as HTML.
import type { Look } from "../design/look.ts";
import type { EnergyPrefs } from "./energy-prefs.ts";

/** Connection state of the source. Same values as the 0.1 contract. */
export type ConnectionState = "connected" | "reconnecting" | "offline";

/**
 * Whether the data in a snapshot may be shown as live.
 * - "loading": the source has never had a complete set of data.
 * - "live": the connection is up and the data is complete and current.
 * - "stale": data was received before, but the connection was lost. The data
 *   is the last known copy and must be shown as old.
 * After a reconnect the freshness stays "stale" until the new data has
 * arrived, even when `connection` already says "connected".
 */
export type Freshness = "loading" | "live" | "stale";

export interface Floor {
  readonly id: string;
  readonly name: string;
  /** Home Assistant floor level, for sorting. Null when not set. */
  readonly level: number | null;
}

export interface Area {
  readonly id: string;
  readonly name: string;
  /** Null for an area without a floor. May name a floor that does not exist. */
  readonly floorId: string | null;
  /** Sensors the user picked for the room. May be missing or dangling. */
  readonly temperatureEntityId: string | null;
  readonly humidityEntityId: string | null;
}

export interface Device {
  readonly id: string;
  /** The name the user gave, else the name of the device. Null if neither. */
  readonly name: string | null;
  readonly areaId: string | null;
}

export type EntityCategory = "config" | "diagnostic";

export type Availability = "available" | "unavailable" | "unknown";

export interface EntityState {
  /** The raw state, for example "on", "21.5", "unavailable". Never trust it. */
  readonly value: string;
  /** "unavailable" and "unknown" are the two special states of Home Assistant. */
  readonly availability: Availability;
  /** A Map, so that keys such as `__proto__` and `constructor` are plain data. */
  readonly attributes: ReadonlyMap<string, unknown>;
  /** Milliseconds since the epoch. */
  readonly lastChanged: number;
}

export interface Entity {
  /** `domain.object_id`. The key of the map it lives in. */
  readonly id: string;
  /** The part of the id before the first dot. */
  readonly domain: string;
  /** The display name, chosen by the source. Never empty. */
  readonly name: string;
  readonly deviceId: string | null;
  /**
   * The area set on the entity itself. Null means: follow the device. The data
   * layer (phase 1.2) works out the effective area. May be dangling.
   */
  readonly areaId: string | null;
  /** Hidden by the user or the integration. Still present, the data layer decides. */
  readonly hidden: boolean;
  readonly category: EntityCategory | null;
  /** False for an entity that has a state but no registry entry. */
  readonly registered: boolean;
  /** The icon name from Home Assistant, such as `mdi:lamp`. Data only (decision 0007). */
  readonly iconName: string | null;
  /** The integration that it comes from, as the registry says. Only ever compared (contract 3.3b). */
  readonly platform?: string | null;
  /** Null when the registry lists the entity but Home Assistant has no state. */
  readonly state: EntityState | null;
}

/**
 * What people changed, the house and the user together (contract 2.1). Made by `mergeSettings` only.
 * Ids that this home does not have are in it too: they are ignored.
 */
export interface HomeSettings {
  /** Area ids that come first on their floor, in this order. The rest follows as it was. */
  readonly roomsOrder: readonly string[];
  /** Area ids that Home, Lamps and Climate leave out. Security never does. */
  readonly hiddenRooms: ReadonlySet<string>;
  /** What the pencil of a room changed, by area id (contract 2.5a). */
  readonly rooms: ReadonlyMap<string, RoomSettings>;
  /** Helpers, scripts and the like that somebody put on a page: only these are operated (contract 3.3a). */
  readonly controls: ReadonlySet<string>;
  /** The TVs that somebody gave a remote (contract 3.3b). */
  readonly remotes?: ReadonlySet<string>;
  /** What each layer says under `modules`, when the Media page is on (contract 3.3c). */
  readonly media?: readonly unknown[] | undefined;
  /** The same, when the Energy page is on (contract 3.3d). */
  readonly energy?: readonly unknown[] | undefined;
  /** Entity ids that the pages leave out. Security never does, and an alarm always shows. */
  readonly hiddenItems: ReadonlySet<string>;
  /** Own names, by entity id. Not cleaned: hostile, like every name. */
  readonly itemNames: ReadonlyMap<string, string>;
  readonly look: Look;
  /**
   * What each layer says about the modules, the lowest first, as it came (contract 3.2). Hostile: only
   * `moduleOptions` reads it. Missing: every module is off.
   */
  readonly modules?: readonly unknown[] | undefined;
  /** The same, whatever is on: a tablet at rest shows the weather also without the greeting (contract 3.3e). */
  readonly layers?: readonly unknown[] | undefined;
  /** What protects the house (contract 2.5b). Null: not read yet, so everything asks first. Missing: this source has no settings. */
  readonly safety?: Safety | null | undefined;
  /** They were damaged and there was no copy: null until an administrator saved them again. */
  readonly safetyLost?: boolean | undefined;
  /** They were damaged and came back from a copy of this moment (milliseconds), until an administrator saved them. */
  readonly safetyFrom?: number | undefined;
  /** The person may change the house and the safety settings. The server decides again at a save. */
  readonly admin?: boolean | undefined;
  /** The questions of the setup that are still open: about the person, the house, or both (contract 2.2). Missing: not known. */
  readonly setup?: SetupOpen | null | undefined;
}

export type SetupOpen = "all" | "house" | "user";

export interface RoomSettings {
  readonly name?: string | undefined;
  /** Entity ids that come first in their group, in this order. */
  readonly order: readonly string[];
  /** Entity ids from elsewhere that the page of the room shows too. */
  readonly extra: readonly string[];
  /** Only these make the room light up. Missing: whatever is in the room. */
  readonly inUseBy?: readonly string[] | undefined;
}

/**
 * The safety settings, for everybody (decision 0029). Ids in the form that Home Assistant uses. Made by
 * `safetyOf` only.
 */
export interface Safety {
  /** These always ask first, like a lock. */
  readonly deliberate: ReadonlySet<string>;
  /** A script, a scene, a button or an automation of these need not ask first. `deliberate` wins. */
  readonly notAsked: ReadonlySet<string>;
  /** Doors and windows inside the house. */
  readonly inside: ReadonlySet<string>;
  /** Taken off the Security page. An alarm of them still shows. */
  readonly notWatched: ReadonlySet<string>;
  /** Must be there: one that is gone or says nothing does not report. */
  readonly expected: ReadonlySet<string>;
  /** After so long without a change a card says how old a state is. */
  readonly oldAfterHours: number;
}

/**
 * Everything the cards see. Immutable: never change it. Disabled entities are
 * not in it, because Home Assistant does not send them. Groups are entities
 * whose state has an attribute `entity_id` with a list of member ids.
 *
 * Collections are Maps in the order Home Assistant gives them (floors by
 * registry order, areas by registry order). References between them can dangle.
 *
 * An entity object that did not change keeps its identity between snapshots, so
 * a card re-renders only when `home.entities.get(id) !== previous`. The maps
 * themselves are new objects on every revision.
 */
export interface HomeSnapshot {
  /**
   * The time zone of Home Assistant (`config.time_zone`), as Home Assistant says it, not checked: it is
   * hostile input and may not even be a text. The history pop-up uses only a name that `Intl` accepts,
   * and without one the zone of the tablet. Missing when Home Assistant does not say.
   */
  readonly timeZone?: string | undefined;
  /** The unit in which a thermostat reports, as Home Assistant says it: only compared, never shown. */
  readonly temperatureUnit?: unknown;
  /** Starts at 1 and rises with every delivered snapshot. */
  readonly revision: number;
  readonly connection: ConnectionState;
  readonly freshness: Freshness;
  /** Milliseconds since the epoch of the last moment the data was live. Null unless stale. */
  readonly staleSince: number | null;
  readonly floors: ReadonlyMap<string, Floor>;
  readonly areas: ReadonlyMap<string, Area>;
  readonly devices: ReadonlyMap<string, Device>;
  readonly entities: ReadonlyMap<string, Entity>;
  /** Missing: nobody changed anything. */
  readonly settings?: HomeSettings;
}

/** Service data for an action. Built by our own cards, never by the house. */
export type ActionData = Readonly<
  Record<string, string | number | boolean | null | readonly (string | number)[]>
>;

/**
 * Proof that a person confirmed one action that needs a deliberate step:
 * locks, alarm panels, garage doors, windows, valves, sirens and anything that
 * may hold one. Made only by the confirmation step of a card, with
 * `createDeliberateIntent`. It is good for one call (`id`), for one entity, one
 * service and the same `data`. It guards against a wrong tap or a wrong
 * handler. It is not a security border against code in the page: Home
 * Assistant decides who may do what.
 */
export interface DeliberateIntent {
  /** Unique per confirmation. A source accepts an id once. */
  readonly id: string;
  readonly entityId: string;
  readonly service: string;
  /** The data of the call that was confirmed. Must equal the data of the call. */
  readonly data?: ActionData;
  /** Milliseconds since the epoch. Refused when older than 15 seconds or in the future. */
  readonly confirmedAt: number;
}

/**
 * One service call on one entity. The domain is always the domain of the
 * entity, so a card can never call another domain. `service` is the Home
 * Assistant service name, for example "turn_on", "toggle" or "unlock".
 */
export interface ActionRequest {
  readonly entityId: string;
  readonly service: string;
  readonly data?: ActionData;
  /** Required when `requiresDeliberateAction` says so. */
  readonly deliberate?: DeliberateIntent;
}

export type HistoryShape = "spans" | "numeric";

export interface HistoryRequest {
  readonly entityId: string;
  /** Milliseconds since the epoch. `start` < `end`. */
  readonly start: number;
  readonly end: number;
  /** "spans" for lamps and doors, "numeric" for temperature and humidity. */
  readonly shape: HistoryShape;
  /** Wanted number of buckets for "numeric". The source clamps it to 1..500. */
  readonly buckets?: number;
  readonly signal?: AbortSignal;
}

/** A period in which the entity had one state. Spans are in order and do not overlap. */
export interface HistorySpan {
  readonly from: number;
  readonly to: number;
  readonly value: string;
  readonly availability: Availability;
}

/**
 * One bucket of a numeric history. `mean` is for the line. `min` and `max` are
 * the real extremes inside the bucket, for the table: a longer period can
 * never show a lower peak than a shorter one inside it. A block in which nothing changed has the
 * value that still held. A block is missing only when nothing is known: the thing was unavailable,
 * the history starts later, or the block lies in the future.
 */
export interface HistoryBucket {
  readonly from: number;
  readonly to: number;
  readonly mean: number;
  readonly min: number;
  readonly max: number;
  /** How many reports fell in this block, at least 1. Not used to weigh an average. */
  readonly count: number;
  /**
   * How long inside the block a value was known, in milliseconds: the length of the block, less
   * the time before the history starts, after a report that was not a number (unavailable) and
   * after now. `mean` is weighted by how long each value lasted. Without it the whole block counts.
   */
  readonly known?: number;
}

export type HistoryResult =
  | {
      readonly shape: "spans";
      readonly entityId: string;
      readonly start: number;
      readonly end: number;
      readonly spans: readonly HistorySpan[];
    }
  | {
      readonly shape: "numeric";
      readonly entityId: string;
      readonly start: number;
      readonly end: number;
      readonly unit: string | null;
      /** Buckets with no data are left out. */
      readonly buckets: readonly HistoryBucket[];
    };

/** The two layers that a dashboard is changed in (contract 2.1, section 1). */
export type SettingsLayer = "house" | "user";

/** What one save is about. Safety is no layer: nothing overrides it. */
export type SettingsPart = SettingsLayer | "safety";

/** `export` and `import` store nothing: they give a layer as a file, and what a file would make of it. */
export type SettingsCommand = "get" | "export" | "import" | `save_${SettingsPart}`;

/** The way to the settings of the integration, for the edit mode (contract 2.3a, section 1). */
export interface SettingsRoute {
  /**
   * Sends one command and gives the answer as it came: hostile until it is checked. Rejects with a
   * `HomeSourceError`, or with what Home Assistant said: an object with a `code`. Never queues.
   */
  send(command: SettingsCommand, data?: object): Promise<unknown>;
  /** Takes an answer of `get` as the newest one, so that the pages show it at once. */
  use(answer: unknown): void;
}

/** The average power in kW from this moment on, or the energy of that hour in kWh. */
export interface EnergyPoint {
  readonly at: number;
  readonly value: number;
}

/**
 * The questions about energy (contract 3.3d, section 5). They only read. An id that is not in the settings just read,
 * and that is no entity of this home, is refused.
 */
export interface EnergyRoute {
  /** The meters that Home Assistant knows. Nobody set it up: no meters. */
  settings(): Promise<EnergyPrefs>;
  /** Energy in kWh since midnight of Home Assistant, by id. Null: not known. */
  today(ids: readonly string[]): Promise<ReadonlyMap<string, number | null>>;
  /** With `power` averages of 5 minutes in kW, otherwise the kWh of each hour. What is not known is left out. */
  line(
    ids: readonly string[],
    start: number,
    end: number,
    power: boolean,
  ): Promise<ReadonlyMap<string, readonly EnergyPoint[]>>;
}

export interface HomeSource {
  /** Fetched by the page that needs it. Missing: this source knows nothing about energy. */
  energy?(): Promise<EnergyRoute>;
  /** Missing: the settings cannot be changed here. */
  readonly settings?: SettingsRoute;
  /**
   * Calls `listener` with the current snapshot soon after, never during this
   * call, and then after every change. Snapshots may be combined, so a
   * listener can miss a revision but never sees one go back. Returns an
   * unsubscribe function that is safe to call twice. A listener that throws
   * does not stop the others.
   */
  subscribe(listener: (home: HomeSnapshot) => void): () => void;
  /**
   * Resolves when Home Assistant accepted the call. Rejects with a
   * `HomeSourceError`. Never queues a call while the connection is down.
   */
  call(action: ActionRequest): Promise<void>;
  connection(): ConnectionState;
  /**
   * The freshness at this moment, judged now and not at the last snapshot: a device that slept can
   * hold a snapshot that says "live" for hours of old data until a late timer runs. A source that
   * finds the data too old publishes the stale snapshot as well. The deliberate dialog asks it
   * before it opens and again when the person confirms.
   */
  freshness(): Freshness;
  /**
   * The time of Home Assistant now, in milliseconds since the epoch, or null while it is not known
   * (threat T15). Ages and the end of a history period use this clock and never the tablet's, so a
   * tablet with a wrong clock can neither hide an age nor invent one. The confirmation of a
   * deliberate action and `freshness()` compare the clock of the tablet with itself and do not use it.
   */
  serverNow(): number | null;
  /** Rejects with a `HomeSourceError` (also when aborted, code "aborted"). */
  history(request: HistoryRequest): Promise<HistoryResult>;
}

/** Time for a source, so that tests can control it. Only a clock file touches the real timers. */
export interface Clock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  /**
   * A clock that only goes forward and does not follow a change of the time of the device
   * (`performance.now()`). Optional: without it a jump of the tablet's clock is not noticed.
   */
  monotonic?(): number;
}
