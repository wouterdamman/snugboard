// The fake Home Assistant behind the demo page. It serves one invented house and
// keeps the rules of HomeSource (docs/contracts/0.1-interfaces.md, section 3),
// with the same shared checks as the real source. Only the "normal" network
// works until 0.5.5. All time comes from the clock; this file has no timers.
import {
  assertActionShape,
  DELIBERATE_MAX_AGE_MS,
  requiresDeliberateAction,
} from "../src/home/deliberate.ts";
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
import type { Clock, DemoHouse, DemoNetwork } from "./types.ts";

/** The fake source, plus the hooks that tests and the demo page use. */
export interface DemoSource extends HomeSource {
  /** Cuts the fake connection. Live data turns "stale" and calls are refused. */
  dropConnection(): void;
  /** Brings the connection back. The data stays stale until the next delivery. */
  restoreConnection(): void;
  /** Cancels the pending timer and forgets every listener. */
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
  throw new HomeSourceError("rejected", `service ${service} does not apply to ${entity.id}`);
}

/** The intent names this entity and this service, and is at most 15 seconds old. */
function intentMatches(action: ActionRequest, now: number): boolean {
  const intent = action.deliberate;
  if (intent === undefined) return false;
  const age = now - intent.confirmedAt;
  return (
    intent.entityId === action.entityId &&
    intent.service === action.service &&
    age >= 0 &&
    age <= DELIBERATE_MAX_AGE_MS
  );
}

/** Buckets for a numeric history: 1 to 500, and 24 when none is given. */
function clampBuckets(requested: number | undefined): number {
  const wanted = requested === undefined || Number.isNaN(requested) ? DEFAULT_BUCKETS : requested;
  return Math.min(MAX_BUCKETS, Math.max(1, Math.floor(wanted)));
}

/**
 * Answers at once, in a microtask and never with a timer. An abort that happens
 * before the answer is delivered still wins.
 */
function answerAtOnce<T>(signal: AbortSignal | undefined, answer: () => T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const aborted = () => new HomeSourceError("aborted", "the history request was aborted");
    if (signal?.aborted) {
      reject(aborted());
      return;
    }
    const onAbort = () => reject(aborted());
    signal?.addEventListener("abort", onAbort);
    Promise.resolve().then(() => {
      signal?.removeEventListener("abort", onAbort);
      try {
        resolve(answer());
      } catch (error) {
        reject(error);
      }
    });
  });
}

export function createDemoSource(house: DemoHouse, network: DemoNetwork, clock: Clock): DemoSource {
  if (network !== "normal") {
    throw new Error(`network "${network}" is not implemented until 0.5.5`);
  }

  const floors = indexById<Floor>(house.floors);
  const areas = indexById<Area>(house.areas);
  const devices = indexById<Device>(house.devices);
  let entities = indexById<Entity>(house.entities);
  let link: ConnectionState = "connected";
  let freshness: Freshness = "loading";
  let staleSince: number | null = null;
  let revision = 0;
  const listeners = new Set<Listener>();
  let flushQueued = false;
  let refresh: { readonly handle: unknown } | null = null;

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

  /** The first load and the first data after a reconnect both come through here. */
  function scheduleRefresh(): void {
    cancelRefresh();
    const handle = clock.setTimeout(() => {
      refresh = null;
      if (link !== "connected") return;
      freshness = "live";
      staleSince = null;
      publish();
    }, 0);
    refresh = { handle };
  }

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
      if (link !== "connected") {
        throw new HomeSourceError("not_connected", "the connection is down, so nothing was sent");
      }
      const target = entities.get(action.entityId);
      if (target === undefined) throw new HomeSourceError("unknown_entity", "no such entity");
      const state = target.state;
      if (state === null || state.availability !== "available") {
        throw new HomeSourceError("unavailable", "the entity is unavailable");
      }
      if (
        requiresDeliberateAction(target, (id) => entities.get(id)) &&
        !intentMatches(action, clock.now())
      ) {
        throw new HomeSourceError("deliberate_required", "this action needs a deliberate step");
      }
      const value = nextValue(target, state.value, action.service);
      if (value === state.value) return;
      const changed: Entity = { ...target, state: { ...state, value, lastChanged: clock.now() } };
      const next = new Map(entities);
      next.set(target.id, changed);
      entities = next;
      publish();
    },

    connection: () => link,

    async history(request: HistoryRequest): Promise<HistoryResult> {
      const { signal } = request;
      if (signal?.aborted) throw new HomeSourceError("aborted", "the history request was aborted");
      if (!(request.start < request.end)) {
        throw new HomeSourceError("invalid", "start must be before end");
      }
      if (!entities.has(request.entityId))
        throw new HomeSourceError("unknown_entity", "no such entity");
      if (link !== "connected") {
        throw new HomeSourceError("not_connected", "the connection is down");
      }
      const query: HistoryRequest = { ...request, buckets: clampBuckets(request.buckets) };
      return answerAtOnce(signal, () => house.history(query, clock.now()));
    },

    dropConnection() {
      if (link !== "connected") return;
      link = "reconnecting";
      cancelRefresh();
      if (freshness === "live") {
        freshness = "stale";
        staleSince = clock.now();
      }
      publish();
    },

    restoreConnection() {
      if (link === "connected") return;
      link = "connected";
      publish();
      scheduleRefresh();
    },

    dispose() {
      cancelRefresh();
      listeners.clear();
    },
  };

  scheduleRefresh();
  return source;
}
