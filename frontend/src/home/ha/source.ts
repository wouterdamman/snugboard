// The real HomeSource: turns Home Assistant's `hass` object into the HomeSnapshot that the demo
// house gives too (docs/contracts/1.2-data-layer.md, section 1). The panel calls `update(hass)` every
// time Home Assistant sets `hass`. The source reads `states`, the four registries and `connected`,
// and calls `callService` and `callWS`. It never reads the login (threat model T10), opens no
// subscription of its own, and has no real timers: all time comes from the clock.

import type { Hass } from "../../types.ts";
import {
  assertActionShape,
  assertDeliberate,
  createIntentLedger,
  listedIn,
} from "../deliberate.ts";
import { HomeSourceError } from "../errors.ts";
import { cleanName, parseDecimal } from "../text.ts";
import type {
  ActionRequest,
  Area,
  Clock,
  ConnectionState,
  Device,
  Entity,
  Floor,
  Freshness,
  HistoryRequest,
  HistoryResult,
  HomeSnapshot,
  HomeSource,
} from "../types.ts";
import { createSettingsReader } from "./ask-settings.ts";
import { browserPage, type PageVisibility } from "./page.ts";
import {
  type EntityCache,
  isRaw,
  type RecordCache,
  readAreas,
  readDevices,
  readEntities,
  readFloors,
} from "./read.ts";
import { agreesWithStates, parseDateHeader } from "./server-time.ts";
import {
  CALL_TIMEOUT_MS,
  DEFAULT_BUCKETS,
  HISTORY_TIMEOUT_MS,
  MAX_BUCKETS,
  MAX_STATE_LENGTH,
  PING_INTERVAL_MS,
  PING_TIMEOUT_MS,
  PROOF_MAX_AGE_MS,
  TIME_JUMP_MS,
  TIME_REFRESH_MS,
  TIME_RETRY_MAX_MS,
  TIME_TIMEOUT_MS,
} from "./settings.ts";
import { sendWs } from "./socket.ts";

/** The real source, plus the two hooks of the panel. */
export interface HaSource extends HomeSource {
  /** Gives the source the new `hass`. Call it every time Home Assistant sets it. */
  update(hass: Hass | undefined): void;
  /** Cancels every timer and wait, and forgets every listener. */
  dispose(): void;
}

interface Listener {
  readonly fn: (home: HomeSnapshot) => void;
  delivered: number;
}

/** Ends a wait early, rejecting it with the given error. */
type Stop = (error: HomeSourceError) => void;

/** A service name of Home Assistant: lower case, digits and underscores. */
const SERVICE = /^[a-z0-9_]+$/;

/** Home Assistant's code for "connection lost", as a number or inside an error result. */
const ERR_CONNECTION_LOST = 3;

function isConnectionLost(error: unknown): boolean {
  if (error === ERR_CONNECTION_LOST) return true;
  const inner = isRaw(error) ? error.error : undefined;
  return isRaw(inner) && inner.code === ERR_CONNECTION_LOST;
}

/** What Home Assistant said, for the log and never for the screen: short, and only text. */
function saidBy(error: unknown): string {
  const source = isRaw(error) && isRaw(error.error) ? error.error : error;
  const code = isRaw(source) && typeof source.code === "string" ? source.code : "unknown";
  const message = isRaw(source) ? cleanName(source.message) : null;
  return `Home Assistant said ${cleanName(code) ?? "unknown"}${message === null ? "" : `: ${message}`}`;
}

/** The wait for an answer ran out of time. */
const noAnswer = () => new HomeSourceError("no_answer", "no answer within the time limit");

function clampBuckets(requested: number | undefined): number {
  const wanted =
    typeof requested !== "number" || Number.isNaN(requested) ? DEFAULT_BUCKETS : requested;
  return Math.min(MAX_BUCKETS, Math.max(1, Math.floor(wanted)));
}

function isoOf(time: number): string {
  try {
    return new Date(time).toISOString();
  } catch {
    throw new HomeSourceError("invalid", "start or end is not a time");
  }
}

/**
 * `first`: the settings that the registration of the panel holds, for the first draw. `user`: the id of
 * the person, for the look that this device remembers.
 */
export function createHaSource(
  clock: Clock,
  page: PageVisibility = browserPage,
  first?: unknown,
  user?: unknown,
): HaSource {
  let hass: Hass | undefined;
  let disposed = false;

  // What was read the last time. Replaced, never changed, so a snapshot can share them.
  let floors: ReadonlyMap<string, Floor> = new Map();
  let areas: ReadonlyMap<string, Area> = new Map();
  let devices: ReadonlyMap<string, Device> = new Map();
  let entities: ReadonlyMap<string, Entity> = new Map();
  const floorCache: RecordCache<Floor> = new WeakMap();
  const areaCache: RecordCache<Area> = new WeakMap();
  const deviceCache: RecordCache<Device> = new WeakMap();
  const entityCache: EntityCache = new Map();
  /** The `hass` collections that the maps above were built from. */
  const readFrom: Record<"states" | "entities" | "devices" | "areas" | "floors", unknown> = {
    states: undefined,
    entities: undefined,
    devices: undefined,
    areas: undefined,
    floors: undefined,
  };
  /** `hass.states` as of the last update: the loss of the connection is measured against it. */
  let statesRef: unknown;
  /** `hass.config.time_zone` as it is: hostile input, checked by the one who uses it. */
  let timeZone: string | undefined;
  let temperatureUnit: unknown;
  /** Whether the last update had states and all four registries. */
  let complete = false;

  // Freshness (threat model T14).
  let loadedOnce = false;
  let linked: boolean | null = null;
  let freshness: Freshness = "loading";
  let staleSince: number | null = null;
  let lastLiveAt: number | null = null;
  /** After the connection was lost: stale until Home Assistant has replaced `states`. */
  let awaitingStates = false;
  let statesAtLoss: unknown;
  /** The last active check got no answer, or is too long ago to say anything. */
  let pingFailed = false;
  /** The last moment that proves the connection: the first data, new states after a loss, a pong. */
  let provenAt = 0;
  /** The check that waits for its answer. An answer to any other check is ignored. */
  let checking: object | null = null;
  let ticker: unknown = null;

  // The time of Home Assistant (contract 1.2, section 4): how far it is ahead of the tablet's clock.
  let offset: number | null = null;
  /** When it was measured on the monotonic clock, and how far that clock was from the tablet's. */
  let measured = 0;
  let measuredSkew = 0;
  /** The request for the time waits for its answer. */
  let askingTime = false;
  /** Requests in a row that gave no time, and the monotonic moment before which none is made. */
  let timeFailures = 0;
  let timeRetryAt = 0;
  /** The monotonic clock does not follow a change of the time of the device. Without one: the clock. */
  const mono = (): number => clock.monotonic?.() ?? clock.now();
  /** How far the clock of the tablet is from the monotonic one: it changes when the clock jumps. */
  const skew = (): number => clock.now() - mono();
  const jumped = (from: number): boolean => Math.abs(skew() - from) > TIME_JUMP_MS;

  const ledger = createIntentLedger();
  const listeners = new Set<Listener>();
  const waits = new Set<Stop>();
  let revision = 0;
  let flushQueued = false;
  let dirty = true;

  function connectionOf(): ConnectionState {
    if (linked === true) return "connected";
    return linked === false ? "reconnecting" : "offline";
  }

  function build(): HomeSnapshot {
    revision += 1;
    const loaded = freshness !== "loading";
    return {
      revision,
      connection: connectionOf(),
      freshness,
      staleSince,
      timeZone,
      temperatureUnit,
      floors: new Map(loaded ? floors : []),
      areas: new Map(loaded ? areas : []),
      devices: new Map(loaded ? devices : []),
      entities: new Map(loaded ? entities : []),
      settings: reader.current(),
    };
  }

  const reader = createSettingsReader(
    first,
    user,
    (message) => waitFor(send(message), PING_TIMEOUT_MS, noAnswer),
    () => {
      if (!disposed) changed();
    },
  );
  /** Asks whether the settings changed, with every check of the connection. */
  function askSettings(): void {
    if (linked === true) reader.ask();
  }

  let latest: HomeSnapshot = build();
  dirty = false;

  function current(): HomeSnapshot {
    if (dirty) {
      latest = build();
      dirty = false;
    }
    return latest;
  }

  function deliver(listener: Listener): void {
    if (!listeners.has(listener)) return;
    const home = current();
    if (listener.delivered >= home.revision) return;
    listener.delivered = home.revision;
    try {
      listener.fn(home);
    } catch {
      // a failing listener must not stop the others
    }
  }

  function flush(): void {
    flushQueued = false;
    if (disposed) return;
    for (const listener of Array.from(listeners)) deliver(listener);
  }

  function changed(): void {
    dirty = true;
    if (flushQueued) return;
    flushQueued = true;
    Promise.resolve().then(flush);
  }

  /** What a listener sees of connection and freshness: when it differs, a new snapshot is due. */
  const signature = () => `${connectionOf()}|${freshness}|${staleSince}`;

  /** Works out freshness from what is known now. */
  function judge(): void {
    if (linked !== true) {
      pingFailed = false;
      if (!awaitingStates) {
        awaitingStates = true;
        statesAtLoss = statesRef;
      }
    } else if (awaitingStates && statesRef !== statesAtLoss) {
      awaitingStates = false;
      provenAt = clock.now();
    }
    if (!loadedOnce) {
      freshness = "loading";
    } else if (linked === true && !awaitingStates && !pingFailed && complete) {
      freshness = "live";
      lastLiveAt = clock.now();
      staleSince = null;
    } else {
      if (freshness !== "stale") staleSince = lastLiveAt ?? clock.now();
      freshness = "stale";
    }
  }

  /** Reads `hass` into the maps. Returns true when a map changed. */
  function read(source: Hass | undefined): boolean {
    const raw = source ?? {};
    linked = typeof raw.connected === "boolean" ? raw.connected : null;
    const states: unknown = raw.states;
    const registry: unknown = raw.entities;
    const devicesRaw: unknown = raw.devices;
    const areasRaw: unknown = raw.areas;
    const floorsRaw: unknown = raw.floors;
    statesRef = states;
    let data = false;
    const unit = raw.config?.unit_system?.temperature;
    if (unit !== temperatureUnit) {
      temperatureUnit = unit;
      data = true;
    }
    const zone = raw.config?.time_zone;
    if (zone !== timeZone) {
      // Not checked here: the history pop-up takes only a name that is text and that `Intl` accepts.
      timeZone = zone as string | undefined;
      data = true;
    }
    if (
      isRaw(states) &&
      isRaw(registry) &&
      isRaw(devicesRaw) &&
      isRaw(areasRaw) &&
      isRaw(floorsRaw)
    ) {
      complete = true;
      // A collection that is the same object as last time is not read again.
      if (readFrom.floors !== floorsRaw) {
        const next = readFloors(floorsRaw, floorCache, floors);
        data = data || next !== floors;
        floors = next;
        readFrom.floors = floorsRaw;
      }
      if (readFrom.areas !== areasRaw) {
        const next = readAreas(areasRaw, areaCache, areas);
        data = data || next !== areas;
        areas = next;
        readFrom.areas = areasRaw;
      }
      const devicesChanged = readFrom.devices !== devicesRaw;
      if (devicesChanged) {
        const next = readDevices(devicesRaw, deviceCache, devices);
        data = data || next !== devices;
        devices = next;
        readFrom.devices = devicesRaw;
      }
      if (devicesChanged || readFrom.states !== states || readFrom.entities !== registry) {
        const next = readEntities(states, registry, devices, entityCache, entities);
        data = data || next !== entities;
        entities = next;
        readFrom.states = states;
        readFrom.entities = registry;
      }
      if (!loadedOnce) provenAt = clock.now();
      loadedOnce = true;
    } else {
      complete = false;
    }
    judge();
    return data;
  }

  /** The two timers of the active check: the tick every PING_INTERVAL_MS, and each check's timeout. */
  function tick(): void {
    arm();
    if (page.visible()) {
      look();
      void askTime();
      askSettings();
    }
  }

  function arm(): void {
    if (ticker !== null) clock.clearTimeout(ticker);
    ticker = clock.setTimeout(tick, PING_INTERVAL_MS);
  }

  /** Waits for `promise` for `ms` on the clock. An abort or `dispose` ends the wait at once. */
  function waitFor<T>(
    promise: PromiseLike<T>,
    ms: number,
    onTimeout: () => HomeSourceError,
    signal?: AbortSignal,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let finished = false;
      let handle: unknown = null;
      const finish = (act: () => void): void => {
        if (finished) return;
        finished = true;
        waits.delete(stop);
        signal?.removeEventListener("abort", onAbort);
        if (handle !== null) clock.clearTimeout(handle);
        act();
      };
      const stop: Stop = (error) => finish(() => reject(error));
      const onAbort = () => stop(new HomeSourceError("aborted", "the request was aborted"));
      waits.add(stop);
      signal?.addEventListener("abort", onAbort);
      handle = clock.setTimeout(() => stop(onTimeout()), ms);
      Promise.resolve(promise).then(
        (value) => finish(() => resolve(value)),
        (error) => finish(() => reject(error)),
      );
    });
  }

  function send(message: Parameters<typeof sendWs>[1]): Promise<unknown> {
    try {
      if (hass === undefined) throw new HomeSourceError("not_connected", "no data yet");
      return sendWs(hass, message);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  /** The active check: a ping. No answer within PING_TIMEOUT_MS makes the data stale. */
  function check(): void {
    if (disposed || checking !== null || !loadedOnce || linked !== true) return;
    const id = {};
    checking = id;
    waitFor(send({ type: "ping" }), PING_TIMEOUT_MS, noAnswer).then(
      () => settleCheck(id, true),
      () => settleCheck(id, false),
    );
  }

  function settleCheck(id: object, answered: boolean): void {
    if (checking !== id) return;
    checking = null;
    if (disposed || linked !== true) return;
    // A refused check ends in dispose or a lost connection: neither says anything about the data.
    const before = signature();
    pingFailed = !answered;
    if (answered) provenAt = clock.now();
    judge();
    if (signature() !== before) changed();
  }

  /**
   * Judges how old the last proof is. After a long time without an answer (the page was hidden, the
   * device slept) the data is stale at once and not only when a check fails: until then a person
   * would see, and could confirm an action on, the state of hours ago. A check from before that
   * time says nothing either, and neither do new states: both may have waited since then. A clock
   * that went back gives a negative age, which proves nothing. Asked by the tick, by a look, by
   * `call` and by `freshness()`: a browser runs a late timer only when it gets to it, so the age
   * is judged at the moment it matters and not only when a timer happens to run.
   */
  function judgeAge(): void {
    const age = clock.now() - provenAt;
    if (loadedOnce && linked === true && (age < 0 || age > PROOF_MAX_AGE_MS)) {
      const before = signature();
      checking = null;
      pingFailed = true;
      judge();
      if (signature() !== before) changed();
    }
  }

  /**
   * Asks Home Assistant for its time: `GET /api/` answers any signed-in user and its `Date` header
   * says the second. Asked when it is not known or was measured an hour ago (or at once with
   * `force`), one request at a time, never cached, with a time limit. The offset is the time of the
   * header minus the middle of the request, both on the tablet's clock. An answer that is not a
   * valid time, or that came while the tablet's clock jumped, is not used.
   */
  async function askTime(force = false): Promise<void> {
    const from = hass;
    // A `fetchWithAuth` that is not a function throws below, and the catch leaves the time unknown.
    if (disposed || askingTime || linked !== true || !from?.fetchWithAuth) return;
    if (!force && offset !== null && mono() - measured < TIME_REFRESH_MS) return;
    if (!force && mono() < timeRetryAt) return;
    if (force) timeFailures = 0;
    askingTime = true;
    let got = false;
    const controller = new AbortController();
    const sentAt = clock.now();
    const sentSkew = skew();
    try {
      const response = await waitFor(
        from.fetchWithAuth("/api/", { cache: "no-store", signal: controller.signal }),
        TIME_TIMEOUT_MS,
        () => {
          controller.abort();
          return noAnswer();
        },
      );
      const receivedAt = clock.now();
      const header = response.ok ? parseDateHeader(response.headers.get("Date")) : null;
      // The wait is limited, so only a clock that went back can make the request negative.
      if (
        header !== null &&
        receivedAt >= sentAt &&
        !jumped(sentSkew) &&
        agreesWithStates(header, statesRef)
      ) {
        got = true;
        offset = header - (sentAt + receivedAt) / 2;
        measured = mono();
        measuredSkew = skew();
        // Cards draw their ages again: the time may just have become known.
        changed();
      }
    } catch {
      // no answer, or a hostile one: the time stays as it was
    } finally {
      askingTime = false;
      if (got) {
        timeFailures = 0;
        timeRetryAt = 0;
      } else {
        // Without a time: wait twice as long each time, up to an hour. The first failure is
        // retried at the next tick; a reconnect or a jump of the clock starts again at once.
        timeFailures += 1;
        const wait = Math.min(TIME_RETRY_MAX_MS, PING_INTERVAL_MS * 2 ** (timeFailures - 1));
        timeRetryAt = mono() + (timeFailures <= 1 ? 0 : wait);
      }
    }
  }

  /** Checks the connection: the age first, then an active check. */
  function look(): void {
    judgeAge();
    check();
  }

  const onVisible = () => {
    if (disposed || !page.visible()) return;
    arm();
    look();
    void askTime();
    askSettings();
  };
  const stopWatching = page.onChange(onVisible);
  arm();

  function requireConnection(): void {
    if (disposed) throw new HomeSourceError("not_connected", "the source was stopped");
    if (linked !== true || freshness === "loading") {
      throw new HomeSourceError("not_connected", "the connection is down or the data is loading");
    }
  }

  const source: HaSource = {
    subscribe(fn) {
      const listener: Listener = { fn, delivered: 0 };
      listeners.add(listener);
      // The first delivery is a microtask later, so it never happens during subscribe.
      Promise.resolve().then(() => deliver(listener));
      return () => {
        listeners.delete(listener);
      };
    },

    update(next) {
      if (disposed) return;
      hass = next;
      const wasLinked = linked;
      const before = signature();
      let moved: boolean;
      try {
        moved = read(next);
      } catch {
        // `hass` is hostile: an object that throws when it is read is data we cannot trust.
        complete = false;
        judge();
        moved = true;
      }
      if (moved || signature() !== before) changed();
      // After connecting and after every reconnect: the time of Home Assistant, and the settings.
      if (linked === true && wasLinked !== true) {
        void askTime(true);
        askSettings();
      }
    },

    async call(request: ActionRequest): Promise<void> {
      // Read once: what is judged is what is sent, also when the object of the caller changes or
      // answers differently each time.
      const { entityId, service: name, data: asked, deliberate } = request;
      const action: ActionRequest = {
        entityId,
        service: name,
        ...(asked === undefined ? {} : { data: asked }),
        ...(deliberate === undefined ? {} : { deliberate }),
      };
      assertActionShape(action);
      if (typeof action.service !== "string" || !SERVICE.test(action.service)) {
        throw new HomeSourceError("invalid", "the service name is not valid");
      }
      // Before the connection and the entity: a timer that is late must not let old data through.
      judgeAge();
      requireConnection();
      const entity = entities.get(action.entityId);
      if (entity === undefined) throw new HomeSourceError("unknown_entity", "no such entity");
      if (entity.state === null || entity.state.availability === "unavailable") {
        throw new HomeSourceError("unavailable", "the entity is unavailable");
      }
      assertDeliberate(action, entity, (id) => entities.get(id), {
        now: clock.now(),
        freshness,
        ledger,
        listed: listedIn(reader.current()),
      });
      const sent = hass;
      if (sent === undefined || typeof sent.callService !== "function") {
        throw new HomeSourceError("failed", "Home Assistant has no callService");
      }
      // The one service that is not of the domain of its entity: a key of an LG TV (contract 3.3b, section 3).
      const domain =
        entity.domain === "media_player" && action.service === "button" ? "webostv" : entity.domain;
      // The target is the entity and nothing else, and never part of the data.
      const target = { entity_id: entity.id };
      const data = { ...action.data };
      let answer: Promise<unknown>;
      try {
        answer = sent.callService(domain, action.service, data, target, false);
      } catch (error) {
        throw new HomeSourceError("failed", saidBy(error));
      }
      try {
        await waitFor(answer, CALL_TIMEOUT_MS, noAnswer);
      } catch (error) {
        if (error instanceof HomeSourceError) throw error;
        // The connection went down after the call was sent: it may have been carried out.
        if (isConnectionLost(error))
          throw new HomeSourceError("no_answer", "the connection was lost");
        throw new HomeSourceError("rejected", saidBy(error));
      }
    },

    connection: connectionOf,

    settings: {
      async send(command, data) {
        // Home Assistant would queue it while the connection is down, and nobody would know.
        requireConnection();
        const type = `snugboard/settings/${command}`;
        return waitFor(send({ ...data, type }), CALL_TIMEOUT_MS, noAnswer);
      },
      // floor-ok: use is our own method, not a browser one
      use: reader.use,
    },

    freshness() {
      judgeAge();
      return freshness;
    },

    serverNow() {
      if (offset !== null && jumped(measuredSkew)) {
        // The time of the tablet changed: the offset is no longer true. Ask again.
        offset = null;
        void askTime(true);
      }
      return offset === null ? null : clock.now() + offset;
    },

    async history(request: HistoryRequest): Promise<HistoryResult> {
      const { signal, start, end, shape } = request;
      if (signal?.aborted) throw new HomeSourceError("aborted", "the history request was aborted");
      if (shape !== "spans" && shape !== "numeric") {
        throw new HomeSourceError("invalid", "the shape is not spans or numeric");
      }
      if (typeof start !== "number" || typeof end !== "number" || !(start < end)) {
        throw new HomeSourceError("invalid", "start must be before end");
      }
      requireConnection();
      const entity = entities.get(request.entityId);
      if (entity === undefined) throw new HomeSourceError("unknown_entity", "no such entity");
      const message = {
        type: "history/history_during_period",
        start_time: isoOf(start),
        end_time: isoOf(end),
        entity_ids: [entity.id],
        minimal_response: true,
        no_attributes: true,
      } as const;
      let answer: unknown;
      let read: typeof import("./history.ts");
      try {
        [answer, read] = await Promise.all([
          waitFor(send(message), HISTORY_TIMEOUT_MS, noAnswer, signal),
          import("./history.ts"),
        ]);
      } catch (error) {
        if (error instanceof HomeSourceError) throw error;
        throw isConnectionLost(error)
          ? new HomeSourceError("not_connected", "the connection was lost")
          : new HomeSourceError("rejected", saidBy(error));
      }
      const rows = read.rowsOf(answer, entity.id, MAX_STATE_LENGTH);
      // The future is judged by the clock of Home Assistant. Without it, the end that was asked for.
      const now = source.serverNow() ?? end;
      if (shape === "spans") {
        return {
          shape,
          entityId: entity.id,
          start,
          end,
          spans: read.spansOf(rows, start, end, now),
        };
      }
      const unit = cleanName(entity.state?.attributes.get("unit_of_measurement"));
      return {
        shape,
        entityId: entity.id,
        start,
        end,
        unit,
        buckets: read.bucketsOf(rows, start, end, clampBuckets(request.buckets), now, parseDecimal),
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopWatching();
      if (ticker !== null) clock.clearTimeout(ticker);
      ticker = null;
      for (const stop of Array.from(waits)) {
        stop(new HomeSourceError("aborted", "the source was stopped"));
      }
      listeners.clear();
    },
  };

  return source;
}
