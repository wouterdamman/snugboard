// The fake Home Assistant behind the demo page. It serves one invented house and
// keeps the rules of HomeSource (docs/contracts/0.1-interfaces.md, section 3),
// with the same shared checks as the real source. How the connection behaves
// (normal, slow, offline, dropping) comes from networkProfile in network.ts.
// All time comes from the clock; this file has no real timers.
import { assertActionShape, assertDeliberate, createIntentLedger } from "../src/home/deliberate.ts";
import { HomeSourceError } from "../src/home/errors.ts";
import type {
  ActionRequest,
  Area,
  ConnectionState,
  Device,
  Entity,
  Floor,
  Freshness,
  HistoryRequest,
  HistoryResult,
  HomeSnapshot,
  HomeSource,
} from "../src/home/types.ts";
import { type NetworkProfile, networkProfile } from "./network.ts";
import type { Clock, DemoHouse, DemoNetwork } from "./types.ts";

/** The fake source, plus the hooks that tests and the demo page use. */
export interface DemoSource extends HomeSource {
  /** Cuts the fake connection. Live data turns "stale" and calls are refused. */
  dropConnection(): void;
  /** Brings the connection back. The data stays stale until the next delivery. */
  restoreConnection(): void;
  /** Cancels every pending timer and wait, and forgets every listener. */
  dispose(): void;
}

const MAX_BUCKETS = 500;
const DEFAULT_BUCKETS = 24;
/** Domains whose state is "on" or "off". They take turn_on, turn_off and toggle. */
const ON_OFF_DOMAINS: readonly string[] = ["light", "switch", "fan", "input_boolean"];

interface Listener {
  readonly fn: (home: HomeSnapshot) => void;
  delivered: number;
}

/** Ends a wait early, rejecting it with the given error. */
type Stop = (error: HomeSourceError) => void;

function indexById<T extends { readonly id: string }>(items: readonly T[]): Map<string, T> {
  const index = new Map<string, T>();
  for (const item of items) index.set(item.id, item);
  return index;
}

function copyOf<T>(index: ReadonlyMap<string, T>, loaded: boolean): Map<string, T> {
  return loaded ? new Map(index) : new Map<string, T>();
}

/** The state an action leaves the entity in. Anything else is "rejected". */
function nextValue(entity: Entity, current: string, service: string): string {
  if (ON_OFF_DOMAINS.includes(entity.domain) && (current === "on" || current === "off")) {
    if (service === "turn_on") return "on";
    if (service === "turn_off") return "off";
    if (service === "toggle") return current === "on" ? "off" : "on";
  }
  if (entity.domain === "lock" && (current === "locked" || current === "unlocked")) {
    if (service === "lock") return "locked";
    if (service === "unlock") return "unlocked";
    if (service === "toggle") return current === "locked" ? "unlocked" : "locked";
  }
  if (entity.domain === "cover" && (current === "open" || current === "closed")) {
    if (service === "open_cover") return "open";
    if (service === "close_cover") return "closed";
    if (service === "toggle") return current === "open" ? "closed" : "open";
  }
  if (entity.domain === "alarm_control_panel") {
    if (service === "alarm_disarm") return "disarmed";
    if (service === "alarm_arm_home") return "armed_home";
    if (service === "alarm_arm_away") return "armed_away";
  }
  // A scene keeps the time it was last switched on. The demo only marks it.
  if (entity.domain === "scene" && service === "turn_on") return "scening";
  throw new HomeSourceError("rejected", `service ${service} does not apply to ${entity.id}`);
}

/** Buckets for a numeric history: 1 to 500, and 24 when none is given. */
function clampBuckets(requested: number | undefined): number {
  const wanted = requested === undefined || Number.isNaN(requested) ? DEFAULT_BUCKETS : requested;
  return Math.min(MAX_BUCKETS, Math.max(1, Math.floor(wanted)));
}

export function createDemoSource(house: DemoHouse, network: DemoNetwork, clock: Clock): DemoSource {
  const profile: NetworkProfile = networkProfile(network);
  const floors = indexById<Floor>(house.floors);
  const areas = indexById<Area>(house.areas);
  const devices = indexById<Device>(house.devices);
  let entities = indexById<Entity>(house.entities);
  let link: ConnectionState = profile.online ? "connected" : "offline";
  const ledger = createIntentLedger();
  let freshness: Freshness = "loading";
  let staleSince: number | null = null;
  let revision = 0;
  const listeners = new Set<Listener>();
  let flushQueued = false;
  let refresh: { readonly handle: unknown } | null = null;
  /** The next automatic drop (live time) or restore (down time). Dropping networks only. */
  let cycle: unknown = null;
  /** Live time before the next automatic drop. */
  let nextLiveMs = profile.dropAfterMs ?? 0;
  /** Actions and history requests that are waiting on the clock. */
  const waits = new Set<Stop>();

  // Every snapshot gets a new revision and new maps. Entity objects are shared,
  // so an entity that did not change keeps its identity. Nothing is loaded
  // until the first refresh: "loading" never shows data.
  function build(): HomeSnapshot {
    revision += 1;
    const loaded = freshness !== "loading";
    return {
      revision,
      connection: link,
      freshness,
      staleSince,
      floors: copyOf(floors, loaded),
      areas: copyOf(areas, loaded),
      devices: copyOf(devices, loaded),
      entities: copyOf(entities, loaded),
    };
  }

  let latest: HomeSnapshot = build();

  function deliver(listener: Listener): void {
    if (!listeners.has(listener) || listener.delivered >= latest.revision) return;
    listener.delivered = latest.revision;
    try {
      listener.fn(latest);
    } catch {
      // a failing listener must not stop the others
    }
  }

  function flush(): void {
    flushQueued = false;
    for (const listener of Array.from(listeners)) deliver(listener);
  }

  function publish(): void {
    latest = build();
    if (flushQueued) return;
    flushQueued = true;
    Promise.resolve().then(flush);
  }

  function cancelRefresh(): void {
    if (refresh === null) return;
    clock.clearTimeout(refresh.handle);
    refresh = null;
  }

  function cancelCycle(): void {
    if (cycle === null) return;
    clock.clearTimeout(cycle);
    cycle = null;
  }

  /** Waits `ms` on the clock (or one microtask when 0). An abort clears the timer and rejects. */
  function wait(ms: number, signal: AbortSignal | undefined, message: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new HomeSourceError("aborted", message));
        return;
      }
      let handle: unknown = null;
      let finished = false;
      const finish = (): boolean => {
        if (finished) return false;
        finished = true;
        waits.delete(stop);
        signal?.removeEventListener("abort", onAbort);
        if (handle !== null) clock.clearTimeout(handle);
        return true;
      };
      const onAbort = () => {
        if (finish()) reject(new HomeSourceError("aborted", message));
      };
      const stop: Stop = (error) => {
        if (finish()) reject(error);
      };
      const done = () => {
        if (finish()) resolve();
      };
      waits.add(stop);
      signal?.addEventListener("abort", onAbort);
      if (ms === 0) Promise.resolve().then(done);
      else handle = clock.setTimeout(done, ms);
    });
  }

  /** The first load and the first data after a reconnect both come through here. */
  function scheduleRefresh(delay: number): void {
    cancelRefresh();
    const handle = clock.setTimeout(() => {
      refresh = null;
      if (link !== "connected") return;
      freshness = "live";
      staleSince = null;
      publish();
      armDrop();
    }, delay);
    refresh = { handle };
  }

  /** Dropping networks: the connection goes down after the live time that is due. */
  function armDrop(): void {
    if (profile.dropAfterMs === null) return;
    cancelCycle();
    cycle = clock.setTimeout(() => {
      cycle = null;
      cutLink();
      cycle = clock.setTimeout(() => {
        cycle = null;
        restoreLink();
      }, profile.downMs);
    }, nextLiveMs);
  }

  /** The connection goes down. Live data turns stale and keeps its last known copy. */
  function cutLink(): void {
    cancelRefresh();
    link = "reconnecting";
    if (freshness === "live") {
      freshness = "stale";
      staleSince = clock.now();
    }
    nextLiveMs = profile.upMs;
    publish();
  }

  /** The connection comes back. The data stays stale until the refresh delivers new data. */
  function restoreLink(): void {
    link = "connected";
    publish();
    scheduleRefresh(0);
  }

  /** Calls and history need a connection and data that is not loading. Nothing is queued. */
  function requireConnection(): void {
    if (link !== "connected") {
      throw new HomeSourceError("not_connected", "the connection is down");
    }
    if (freshness === "loading") {
      throw new HomeSourceError("not_connected", "the data is still loading");
    }
  }

  /** Every check of an action, without changing anything. */
  function prepare(action: ActionRequest): void {
    requireConnection();
    const target = entities.get(action.entityId);
    if (target === undefined) throw new HomeSourceError("unknown_entity", "no such entity");
    const state = target.state;
    if (state === null || state.availability !== "available") {
      throw new HomeSourceError("unavailable", "the entity is unavailable");
    }
    assertDeliberate(action, target, (id) => entities.get(id), {
      now: clock.now(),
      freshness,
      ledger,
    });
    nextValue(target, state.value, action.service);
  }

  /** Lands an action: checks the connection and the entity again, then changes it. */
  function commit(action: ActionRequest): void {
    requireConnection();
    const target = entities.get(action.entityId);
    if (target === undefined) throw new HomeSourceError("unknown_entity", "no such entity");
    const state = target.state;
    if (state === null || state.availability !== "available") {
      throw new HomeSourceError("unavailable", "the entity is unavailable");
    }
    const value = nextValue(target, state.value, action.service);
    if (value === state.value) return;
    const changed: Entity = { ...target, state: { ...state, value, lastChanged: clock.now() } };
    const next = new Map(entities);
    next.set(target.id, changed);
    entities = next;
    publish();
  }

  if (profile.loadMs !== null) scheduleRefresh(profile.loadMs);

  const source: DemoSource = {
    subscribe(fn) {
      const listener: Listener = { fn, delivered: 0 };
      listeners.add(listener);
      // The first delivery is a microtask later, so it never happens during subscribe.
      Promise.resolve().then(() => deliver(listener));
      return () => {
        listeners.delete(listener);
      };
    },

    async call(action: ActionRequest): Promise<void> {
      assertActionShape(action);
      prepare(action);
      if (profile.actionMs > 0) {
        await wait(profile.actionMs, undefined, "the action was stopped");
      }
      commit(action);
    },

    connection: () => link,

    freshness: () => freshness,

    async history(request: HistoryRequest): Promise<HistoryResult> {
      const { signal } = request;
      if (signal?.aborted) throw new HomeSourceError("aborted", "the history request was aborted");
      if (!(request.start < request.end)) {
        throw new HomeSourceError("invalid", "start must be before end");
      }
      if (!entities.has(request.entityId))
        throw new HomeSourceError("unknown_entity", "no such entity");
      requireConnection();
      const query: HistoryRequest = { ...request, buckets: clampBuckets(request.buckets) };
      await wait(profile.historyMs, signal, "the history request was aborted");
      requireConnection();
      return house.history(query, clock.now());
    },

    dropConnection() {
      if (link !== "connected") return;
      cancelCycle();
      cutLink();
    },

    restoreConnection() {
      if (link === "connected" || !profile.online) return;
      cancelCycle();
      restoreLink();
    },

    dispose() {
      cancelRefresh();
      cancelCycle();
      for (const stop of Array.from(waits)) {
        stop(new HomeSourceError("aborted", "the source was stopped"));
      }
      listeners.clear();
    },
  };

  return source;
}
