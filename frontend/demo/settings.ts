// The settings of the demo: a pretend integration that keeps them in memory (contracts 2.1 and 2.3a),
// with the rules of the real one that a person can notice: revisions, a refused old copy, and saves
// that go wrong. Reload the page and it starts again. Merged by the same code as the panel's.
import { mergeSettings, SETTINGS_VERSION } from "../src/data/settings.ts";
import type { HomeSettings, SettingsRoute } from "../src/home/types.ts";
import type { DemoHouse, DemoSaves, DemoSettings } from "./types.ts";

type Layer = Record<string, unknown>;

export interface DemoSettingsStore {
  current(): HomeSettings;
  route: SettingsRoute;
}

/** "example": the order turned around, without the room that would come first. */
function layerFor(house: DemoHouse, wanted: DemoSettings): Layer {
  if (wanted === "none") return {};
  const order = house.areas.map((area) => area.id).reverse();
  // Without a prototype, so that a room with the id `__proto__` is one of them.
  const rooms: Record<string, { hidden: boolean }> = Object.create(null);
  for (const id of wanted === "hidden" ? order : order.slice(0, 1)) rooms[id] = { hidden: true };
  return { rooms_order: order, rooms };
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
  const layers: { house: Layer; user: Layer } = { house: layerFor(house, wanted), user: {} };
  const revisions = { house: wanted === "none" ? 0 : 1, user: 0, safety: 0 };
  let current = mergeSettings(layers.house);
  /** Each way of failing happens once, so that trying again can be tried too. */
  let failed = false;

  const use = (answer: unknown): void => {
    const { house: all, user } = answer as { house: unknown; user: unknown };
    current = mergeSettings(all, user);
    changed();
  };

  function save(layer: "house" | "user", settings: Layer, base: unknown) {
    if (!failed && saves !== "work") {
      failed = true;
      if (saves === "conflict") {
        // Somebody else puts the last room first, just before this save.
        const last = house.areas[house.areas.length - 1]?.id;
        layers[layer] = { ...layers[layer], rooms_order: last === undefined ? [] : [last] };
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
    layers[layer] = settings;
    revisions[layer] += 1;
    return { version: SETTINGS_VERSION, revision: revisions[layer], not_applied: [] };
  }

  return {
    current: () => current,
    route: {
      async send(command, data) {
        await wait();
        if (command !== "get") {
          const { settings, base_revision } = data as { settings: Layer; base_revision: unknown };
          return save(command === "save_house" ? "house" : "user", settings, base_revision);
        }
        return {
          version: SETTINGS_VERSION,
          revisions: { ...revisions },
          house: layers.house,
          user: layers.user,
          safety: {},
          may_save_house: true,
          problem: null,
        };
      },
      use,
    },
  };
}
