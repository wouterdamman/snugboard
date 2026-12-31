// The settings of the demo: a pretend integration that keeps them in memory (contracts 2.1 and 2.3a),
// with the rules of the real one that a person can notice: revisions, a refused old copy, and saves
// that go wrong. Reload the page and it starts again. Merged by the same code as the panel's.
import { mergeSettings, SETTINGS_VERSION, safetyOf, setupOf } from "../src/data/settings.ts";
import type { HomeSettings, SettingsRoute } from "../src/home/types.ts";
import type { DemoHouse, DemoSaves, DemoSettings } from "./types.ts";

type Layer = Record<string, unknown>;

export interface DemoSettingsStore {
  current(): HomeSettings;
  route: SettingsRoute;
}

/** "example": the order turned around, without the room that would come first. */
function layerFor(house: DemoHouse, wanted: DemoSettings): Layer {
  if (wanted === "room") return roomFor(house);
  if (wanted === "modules") return modulesFor(house);
  if (wanted !== "example" && wanted !== "hidden") return {};
  const order = house.areas.map((area) => area.id).reverse();
  // Without a prototype, so that a room with the id `__proto__` is one of them.
  const rooms: Record<string, { hidden: boolean }> = Object.create(null);
  for (const id of wanted === "hidden" ? order : order.slice(0, 1)) rooms[id] = { hidden: true };
  return { rooms_order: order, rooms };
}

/**
 * "modules": everything on top of Home, with rows of every form. Found by what things are, so every house
 * has its own: what cleans and plays, a select with a state that counts, a number, and a thing that is gone.
 */
function modulesFor(house: DemoHouse): Layer {
  const of = (domain: string, ...classes: unknown[]) =>
    house.entities
      .filter(
        ({ domain: is, state }) =>
          is === domain &&
          (classes.length === 0 || classes.includes(state?.attributes.get("device_class"))),
      )
      .map(({ id }) => id);
  const rows: Record<string, unknown> = Object.create(null);
  const row = (key: string, entity: string | undefined, more: Layer = {}) => {
    if (entity !== undefined) rows[key] = { entity, ...more };
  };
  row("robot", of("vacuum")[0], { open: "room" });
  row("music", of("media_player")[0], { open: "room" });
  row("music2", of("media_player")[1], { open: "room" });
  row("heating", of("climate")[0], { open: "climate" });
  const [select] = of("select");
  const state = house.entities.find(({ id }) => id === select)?.state?.value;
  row("program", select, { is: [state ?? "on"], title: "Washing machine" });
  row("warm", of("sensor", "temperature")[0], { above: 0, open: "details" });
  row("door", of("binary_sensor", "door", "window", "opening")[0], { open: "security" });
  row("gone", "sensor.demo_that_is_gone", { is: ["run"], title: "Dishwasher" });
  return {
    modules: {
      greeting: { on: true, weather: of("weather") },
      summary: { on: true, energy: of("sensor", "power", "energy").slice(0, 1) },
      now: { on: true, lamps: true, rows },
    },
  };
}

/** "room": the first room with another name, its last lamp first, something from the second, and less. */
function roomFor(house: DemoHouse): Layer {
  const [room, next] = house.areas;
  if (room === undefined || next === undefined) return {};
  const of = (areaId: string) =>
    house.entities
      .filter((entity) => !entity.hidden && entity.category === null)
      .filter(
        ({ areaId: own, deviceId }) =>
          (own ?? house.devices.find(({ id }) => id === deviceId)?.areaId) === areaId,
      );
  const lamps = of(room.id).filter(({ domain }) => domain === "light");
  const [first, off] = [lamps[lamps.length - 1], lamps[0]];
  const elsewhere = of(next.id)[0];
  const rooms: Layer = Object.create(null);
  const items: Layer = Object.create(null);
  rooms[room.id] = {
    name: "The big room",
    items_order: first ? [first.id] : [],
    extra_items: elsewhere ? [elsewhere.id] : [],
    in_use_by: first ? [first.id] : [],
  };
  if (off) items[off.id] = { hidden: true };
  if (first) items[first.id] = { name: "My favourite lamp" };
  return { rooms, items };
}

/**
 * "safety": a switch that asks first, a door inside, a sensor off the Security page, and a smoke detector
 * that this house should have and does not. Found by what they are, so every house has its own.
 */
function safetyFor(house: DemoHouse, wanted: DemoSettings): Layer {
  if (wanted !== "safety" && wanted !== "copy") return {};
  const first = (domain: string, ...classes: string[]) =>
    house.entities
      .filter(
        ({ domain: is, state }) =>
          is === domain &&
          (classes.length === 0 || classes.includes(String(state?.attributes.get("device_class")))),
      )
      .slice(0, 1)
      .map(({ id }) => id);
  return {
    deliberate: first("switch"),
    inside: first("binary_sensor", "window", "door"),
    not_watched: first("binary_sensor", "vibration", "moisture"),
    expected: [...first("binary_sensor", "smoke"), "binary_sensor.attic_smoke"],
    silent_after_hours: 48,
  };
}

/** The rule of the integration (`weaker_safety` in validation.py; a test compares the two by cases). */
export function weakerSafety(old: Layer, next: Layer): string[] {
  const ids = (from: Layer, key: string) => (from[key] ?? []) as string[];
  const missing = (key: string, from: Layer, to: Layer) =>
    ids(from, key)
      .filter((id) => !ids(to, key).includes(id))
      .map((id) => `${key}/${id}`);
  const hours = (from: Layer) => Number(from.silent_after_hours ?? 24);
  return [
    ...missing("deliberate", old, next),
    ...missing("expected", old, next),
    ...missing("inside", next, old),
    ...missing("not_watched", next, old),
    ...(hours(next) > hours(old) ? ["silent_after_hours"] : []),
  ].sort();
}

/** What the integration answers when a save goes wrong in this way. */
const REFUSALS: Partial<Record<DemoSaves, string>> = {
  fast: "too_fast",
  disk: "write_failed",
  silent: "no_answer",
};

/**
 * `wait` takes as long as an action on this network and rejects without a connection. `changed` is
 * called when the pages must draw other settings.
 */
export function createDemoSettings(
  house: DemoHouse,
  wanted: DemoSettings,
  saves: DemoSaves,
  wait: () => Promise<void>,
  changed: () => void,
): DemoSettingsStore {
  const layers: { house: Layer; user: Layer; safety: Layer } = {
    house: layerFor(house, wanted),
    user: {},
    safety: safetyFor(house, wanted),
  };
  const revisions = { house: wanted === "none" ? 0 : 1, user: 0, safety: 0 };
  // "unread": the integration never says what protects the house, so everything asks first.
  const knows = wanted !== "unread";
  // "lost": they were damaged, until somebody saves them again.
  let lost = wanted === "lost";
  // "copy": they were damaged and came back from a copy of two days ago.
  let from = wanted === "copy" ? Date.now() - 2 * 24 * 60 * 60 * 1000 : null;
  const merged = (all: unknown, user: unknown, safety: unknown): HomeSettings => ({
    ...mergeSettings(all, user),
    safety: knows && !lost ? safetyOf(safety) : null,
    safetyLost: lost,
    safetyFrom: from ?? undefined,
    admin: true,
    // Only "new" is a home where nobody answered the questions of the setup yet.
    setup: wanted === "new" ? setupOf(all, user, true) : null,
  });
  let current = merged(layers.house, {}, layers.safety);
  /** Each way of failing happens once, so that trying again can be tried too. */
  let failed = false;

  const use = (answer: unknown): void => {
    const { house: all, user, safety } = answer as { [key: string]: unknown };
    current = merged(all, user, safety);
    changed();
  };

  function save(layer: keyof typeof layers, settings: Layer, base: unknown, agreed: unknown) {
    if (!failed && saves !== "work") {
      failed = true;
      if (saves === "conflict") {
        // Somebody else puts the last room first, just before this save.
        const last = house.areas[house.areas.length - 1]?.id;
        layers[layer] =
          layer === "safety"
            ? { ...layers.safety, silent_after_hours: 12 }
            : { ...layers[layer], rooms_order: last === undefined ? [] : [last] };
        revisions[layer] += 1;
      }
      // No answer, although it was saved.
      if (saves === "silent") {
        layers[layer] = settings;
        revisions[layer] += 1;
      }
      const code = REFUSALS[saves];
      if (code !== undefined) throw { code };
    }
    if (base !== revisions[layer]) throw { code: "conflict" };
    if (layer === "safety") {
      const weaker = [...weakerSafety(layers.safety, settings), ...(lost ? ["lost"] : [])].sort();
      const said = Array.isArray(agreed) ? [...agreed].sort() : [];
      if (weaker.length > 0 && said.join() !== weaker.join())
        throw { code: "needs_confirmation", weaker };
      lost = false;
      from = null;
    }
    layers[layer] = settings;
    revisions[layer] += 1;
    return { version: SETTINGS_VERSION, revision: revisions[layer], not_applied: [] };
  }

  return {
    current: () => current,
    route: {
      async send(command, data) {
        await wait();
        if (command === "export" || command === "import") {
          // Not in the first load of the demo.
          const { exportFile, importFile } = await import("./files.ts");
          const asked = data as Layer;
          const layer = layers[asked.layer as "house" | "user"];
          return command === "export"
            ? exportFile(SETTINGS_VERSION, layer, asked)
            : importFile(SETTINGS_VERSION, layer, house, asked);
        }
        if (command !== "get") {
          const { settings, base_revision, weaker } = data as {
            settings: Layer;
            base_revision: unknown;
            weaker?: unknown;
          };
          const layer = command.slice(5) as keyof typeof layers;
          return save(layer, settings, base_revision, weaker);
        }
        return {
          version: SETTINGS_VERSION,
          revisions: { ...revisions },
          house: layers.house,
          user: layers.user,
          safety: lost ? null : layers.safety,
          safety_problem: lost ? "lost" : from === null ? null : "from_copy",
          safety_copy_from: from,
          may_save_house: true,
          problem: null,
        };
      },
      use,
    },
  };
}
