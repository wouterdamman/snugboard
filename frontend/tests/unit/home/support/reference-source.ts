// A tiny in-memory HomeSource. It exists only to prove that the contract test
// can pass, and (with `broken`) that it fails when a rule is broken. The demo
// house (0.5.1) and the real source (1.2) are tested with the same suite.

import { dataProblem } from "../../../../src/home/action-data.ts";
import {
  assertActionShape,
  assertDeliberate,
  createIntentLedger,
  DELIBERATE_MAX_AGE_MS,
  isUnsupportedActionDomain,
  requiresDeliberateAction,
} from "../../../../src/home/deliberate.ts";
import { HomeSourceError } from "../../../../src/home/errors.ts";
import type {
  ActionRequest,
  ConnectionState,
  Entity,
  Freshness,
  HistoryRequest,
  HistoryResult,
  HomeSnapshot,
  HomeSource,
} from "../../../../src/home/types.ts";
import type { HomeSourceHarness } from "../home-source-contract.ts";
import { ALLOWED_DATA_KEYS } from "./data-keys.ts";

export type Break =
  | "sync"
  | "stale"
  | "deliberate"
  | "identity"
  | "proto"
  | "peak"
  | "queue"
  | "targets"
  | "group"
  | "values" // checks the names of the keys and nothing else
  | "loading"
  // Sources that check the confirmation themselves and forget one property:
  | "lockonly" // guards only locks and ignores the shared rule
  | "intent-entity"
  | "intent-service"
  | "intent-data"
  | "intent-future"
  | "intent-nonfinite"
  | "intent-old"
  | "intent-reuse"
  | "toggle"
  | "fresh"
  | "freshness" // freshness() always says live
  | "clock"; // serverNow() says the clock of the tablet

/** The properties of a confirmation that a hand-written check can forget. */
export const WEAK_DEFECTS: readonly Break[] = [
  "intent-entity",
  "intent-service",
  "intent-data",
  "intent-future",
  "intent-nonfinite",
  "intent-old",
  "intent-reuse",
  "toggle",
  "fresh",
];

const HOUR = 3_600_000;

function entity(
  id: string,
  name: string,
  value: string,
  extra: Record<string, unknown> = {},
): Entity {
  return {
    id,
    domain: id.split(".")[0] ?? "",
    name,
    deviceId: null,
    areaId: null,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state: {
      value,
      availability:
        value === "unavailable" ? "unavailable" : value === "unknown" ? "unknown" : "available",
      attributes: new Map(Object.entries(extra)),
      lastChanged: 0,
    },
  };
}

/** The state a service leaves an entity in. Undefined: the service does not apply. */
function applied(target: Entity, service: string): string | undefined {
  const value = target.state?.value ?? "";
  if (target.domain === "light" || target.domain === "switch") {
    if (service === "turn_on") return "on";
    if (service === "turn_off") return "off";
    if (service === "toggle") return value === "on" ? "off" : "on";
  }
  if (target.domain === "lock") {
    if (service === "lock") return "locked";
    if (service === "unlock") return "unlocked";
    if (service === "toggle") return value === "locked" ? "unlocked" : "locked";
  }
  if (target.domain === "cover") {
    if (service === "open_cover") return "open";
    if (service === "close_cover") return "closed";
    if (service === "toggle") return value === "open" ? "closed" : "open";
  }
  if (target.domain === "alarm_control_panel") {
    if (service === "alarm_disarm") return "disarmed";
    if (service === "alarm_arm_home") return "armed_home";
    if (service === "alarm_arm_away") return "armed_away";
  }
  if (target.domain === "scene" && service === "turn_on") return "scening";
  return undefined;
}

/**
 * A hand-written check, the way a source might do it without the shared
 * function. It does every part except the one that `defect` leaves out.
 */
function weakCheckFactory(time: () => number, getFreshness: () => Freshness) {
  const used = new Set<string>();
  return function weakCheck(
    action: ActionRequest,
    target: Entity,
    find: (id: string) => Entity | undefined,
    defect: Break,
  ): void {
    if (!requiresDeliberateAction(target, find)) return;
    if (defect !== "fresh" && getFreshness() !== "live") {
      throw new HomeSourceError("not_connected", "stale");
    }
    if (defect !== "toggle" && action.service === "toggle") {
      throw new HomeSourceError("invalid", "toggle");
    }
    const d = action.deliberate;
    const refuse = () => new HomeSourceError("deliberate_required", "needs a deliberate step");
    if (!d) throw refuse();
    if (defect !== "intent-entity" && d.entityId !== action.entityId) throw refuse();
    if (defect !== "intent-service" && d.service !== action.service) throw refuse();
    if (
      defect !== "intent-data" &&
      JSON.stringify(d.data ?? {}) !== JSON.stringify(action.data ?? {})
    ) {
      throw refuse();
    }
    const age = time() - d.confirmedAt;
    if (defect !== "intent-nonfinite" && !Number.isFinite(d.confirmedAt)) throw refuse();
    if (defect !== "intent-future" && age < 0) throw refuse();
    if (defect !== "intent-old" && age > DELIBERATE_MAX_AGE_MS) throw refuse();
    if (defect !== "intent-reuse") {
      if (used.has(d.id)) throw refuse();
      used.add(d.id);
    }
  };
}

export function createReferenceHarness(broken?: Break, empty = false): HomeSourceHarness {
  const time = 1_800_000_000_000;
  let revision = 0;
  let connection: ConnectionState = "connected";
  let freshness: Freshness = "loading";
  let staleSince: number | null = null;
  const ledger = createIntentLedger();
  const weakCheck = weakCheckFactory(
    () => time,
    () => freshness,
  );
  let entities = new Map<string, Entity>();
  const loadable = empty
    ? []
    : [
        entity("light.lamp", "Lamp", "on"),
        entity("light.other", "Other lamp", "off"),
        entity("lock.door", "Door lock", "locked"),
        entity("sensor.temperature", "Temperature", "21", { unit_of_measurement: "C" }),
        entity("group.all_lights", "All lights", "on", {
          entity_id: ["light.lamp", "light.other"],
        }),
        entity("cover.garage_door", "Garage door", "closed", { device_class: "garage" }),
        entity("alarm_control_panel.home", "Home alarm", "disarmed"),
        entity("scene.good_night", "Good night", "2026-01-01T00:00:00+00:00", {
          entity_id: ["light.lamp", "lock.door"],
        }),
      ];
  const listeners = new Map<object, { fn: (home: HomeSnapshot) => void; last: number }>();
  let scheduled = false;
  let latest: HomeSnapshot = build();
  const timers = new Set<ReturnType<typeof setTimeout>>();

  function build(): HomeSnapshot {
    revision += 1;
    return {
      revision,
      connection,
      freshness,
      staleSince,
      floors: new Map(),
      areas: new Map(),
      devices: new Map(),
      entities,
    };
  }
  function publish(): void {
    latest = build();
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(flush);
  }
  function flush(): void {
    scheduled = false;
    for (const listener of [...listeners.values()]) deliver(listener);
  }
  function deliver(listener: { fn: (home: HomeSnapshot) => void; last: number }): void {
    if (listener.last >= latest.revision) return;
    listener.last = latest.revision;
    try {
      listener.fn(latest);
    } catch {
      // a failing listener must not stop the others
    }
  }
  function later(fn: () => void): void {
    const handle = setTimeout(() => {
      timers.delete(handle);
      fn();
    }, 0);
    timers.add(handle);
  }
  function lookup(id: string): Entity | undefined {
    if (broken === "proto") return (Object.fromEntries(entities) as Record<string, Entity>)[id];
    return entities.get(id);
  }
  function sample(id: string, t: number): number {
    return 20 + 5 * Math.sin(t / (7 * HOUR)) + (id.length % 3);
  }

  later(() => {
    entities = new Map(loadable.map((e) => [e.id, e]));
    freshness = "live";
    publish();
  });

  const source: HomeSource = {
    subscribe(fn) {
      const key = {};
      const listener = { fn, last: 0 };
      listeners.set(key, listener);
      if (broken === "sync") deliver(listener);
      else queueMicrotask(() => listeners.has(key) && deliver(listener));
      return () => void listeners.delete(key);
    },
    async call(action: ActionRequest) {
      // "targets" and "group" are sources that forgot one of the two shape checks
      if (broken === "targets") {
        if (isUnsupportedActionDomain(action.entityId))
          throw new HomeSourceError("invalid", "group");
      } else if (broken === "group") {
        if (dataProblem(action.data, action.entityId, action.service) !== null)
          throw new HomeSourceError("invalid", "data");
      } else if (broken === "values") {
        const allowed: readonly string[] = ALLOWED_DATA_KEYS;
        if (Object.keys(action.data ?? {}).some((key) => !allowed.includes(key)))
          throw new HomeSourceError("invalid", "key");
        if (isUnsupportedActionDomain(action.entityId))
          throw new HomeSourceError("invalid", "group");
      } else assertActionShape(action);
      if (
        (connection !== "connected" || (freshness === "loading" && broken !== "loading")) &&
        broken !== "queue"
      )
        throw new HomeSourceError("not_connected", "offline");
      const target = lookup(action.entityId);
      if (!target) throw new HomeSourceError("unknown_entity", "unknown");
      const find = (id: string) => entities.get(id);
      const context = { now: time, freshness, ledger };
      if (broken === "deliberate") {
        // a source that forgot the deliberate step altogether
      } else if (broken === "lockonly") {
        if (target.domain === "lock") assertDeliberate(action, target, find, context);
      } else if (broken !== undefined && WEAK_DEFECTS.includes(broken)) {
        weakCheck(action, target, find, broken);
      } else {
        assertDeliberate(action, target, find, context);
      }
      const next = applied(target, action.service);
      if (next === undefined) throw new HomeSourceError("rejected", "cannot apply");
      const changed = entity(target.id, target.name, next);
      entities = new Map(
        broken === "identity"
          ? [...entities].map(([id, e]) => [id, id === target.id ? changed : { ...e }])
          : [...entities].map(([id, e]) => [id, id === target.id ? changed : e]),
      );
      publish();
    },
    connection: () => connection,
    freshness: () => (broken === "freshness" ? "live" : freshness),
    serverNow: () => (broken === "clock" ? Date.now() : time),
    async history(request: HistoryRequest): Promise<HistoryResult> {
      if (request.signal?.aborted) throw new HomeSourceError("aborted", "aborted");
      if (connection !== "connected" || (freshness === "loading" && broken !== "loading"))
        throw new HomeSourceError("not_connected", "offline");
      if (!(request.start < request.end))
        throw new HomeSourceError("invalid", "start must be before end");
      if (!lookup(request.entityId)) throw new HomeSourceError("unknown_entity", "unknown");
      await new Promise<void>((resolve) => later(resolve));
      if (request.signal?.aborted) throw new HomeSourceError("aborted", "aborted");
      const { entityId, start, end } = request;
      if (request.shape === "spans") {
        const spans = [];
        for (let from = start; from < end; ) {
          const to = Math.min(end, (Math.floor(from / (3 * HOUR)) + 1) * 3 * HOUR);
          spans.push({
            from,
            to,
            value: Math.floor(from / (3 * HOUR)) % 2 ? "on" : "off",
            availability: "available" as const,
          });
          from = to;
        }
        return { shape: "spans", entityId, start, end, spans };
      }
      const count = Math.min(500, Math.max(1, Math.floor(request.buckets ?? 24)));
      const width = (end - start) / count;
      const buckets = [];
      for (let i = 0; i < count; i += 1) {
        const from = start + i * width;
        const to = i === count - 1 ? end : from + width;
        const values: number[] = [];
        for (let t = Math.ceil(from / HOUR) * HOUR; t < to; t += HOUR)
          values.push(sample(entityId, t));
        if (values.length === 0) continue;
        const mean = values.reduce((a, b) => a + b, 0) / values.length;
        const max =
          broken === "peak" && end - start > 12 * HOUR ? Math.min(...values) : Math.max(...values);
        buckets.push({ from, to, mean, min: Math.min(...values), max, count: values.length });
      }
      return { shape: "numeric", entityId, start, end, unit: "C", buckets };
    },
  };

  return {
    source,
    async settle() {
      for (let i = 0; i < 4; i += 1) await new Promise<void>((resolve) => setTimeout(resolve, 0));
    },
    async dropConnection() {
      connection = "reconnecting";
      if (broken !== "stale") {
        freshness = "stale";
        staleSince = time;
      }
      publish();
    },
    async restoreConnection() {
      connection = "connected";
      publish();
      later(() => {
        freshness = "live";
        staleSince = null;
        publish();
      });
    },
    now: () => time,
    serverTime: () => time,
    targets: empty
      ? null
      : {
          routine: "light.lamp",
          deliberate: "lock.door",
          numeric: "sensor.temperature",
          spans: "light.lamp",
          group: "group.all_lights",
          garage: "cover.garage_door",
          alarm: "alarm_control_panel.home",
          scene: "scene.good_night",
        },
    dispose() {
      for (const handle of timers) clearTimeout(handle);
      listeners.clear();
    },
  };
}
