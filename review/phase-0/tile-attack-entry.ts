// Fable review: the real room tile and the real demo source, with a house of my own.
// Bundled and run by tile-attack.mjs. Invented data only.
import "../../frontend/src/cards/room-tile.ts";
import { createDemoSource } from "../../frontend/demo/source.ts";
import type { Clock, DemoHouse } from "../../frontend/demo/types.ts";
import { themeStyles } from "../../frontend/src/design/styles.ts";
import type { Area, Entity, HomeSnapshot } from "../../frontend/src/home/types.ts";

const T = Date.UTC(2026, 11, 28);
function entity(
  id: string,
  name: string,
  value: string | null,
  area: string,
  attributes: Record<string, unknown> = {},
  availability: "available" | "unavailable" = "available",
): Entity {
  return {
    id,
    domain: id.slice(0, id.indexOf(".")),
    name,
    deviceId: null,
    areaId: area,
    hidden: false,
    category: null,
    registered: true,
    iconName: null,
    state:
      value === null
        ? null
        : { value, availability, attributes: new Map(Object.entries(attributes)), lastChanged: T },
  };
}
const area = (id: string, name: string, temp: string | null = null, hum: string | null = null): Area => ({
  id,
  name,
  floorId: null,
  temperatureEntityId: temp,
  humidityEntityId: hum,
});

const RLO = "\u202e";
const areas: Area[] = [
  area("mixed", "Mixed lights"),
  area("lockish", "Light that lists a lock"),
  area("rlo", `Kitchen ${RLO}dekcol srood llA`, "sensor.t_ok"),
  area("bigtemp", "Huge number", "sensor.t_big", "sensor.h_big"),
  area("emptytemp", "Empty state", "sensor.t_empty", "sensor.h_neg"),
  area("hextemp", "Hex state", "sensor.t_hex"),
  area("exptemp", "Exponent state", "sensor.t_exp"),
  area("long", "W".repeat(100000), "sensor.t_ok"),
  area("spoof", "Front door locked, alarm armed", "sensor.t_ok"),
  area("stale", "Stale lamp"),
  area("many", "Many lights"),
  area("numbers", "Numbers", "sensor.n_t", "sensor.n_h"),
  area("dead", "One dead bulb", null, "sensor.h_ok"),
  area("smoke", "Smoke sensor gone", "sensor.t_ok"),
];
const entities: Entity[] = [
  entity("light.m_a", "A", "unavailable", "mixed", {}, "unavailable"),
  entity("light.m_b", "B", "off", "mixed"),
  entity("light.m_c", "C", "off", "mixed"),
  entity("light.l_d", "D", "off", "lockish", { entity_id: ["lock.front"] }),
  entity("light.l_e", "E", "off", "lockish"),
  entity("lock.front", "Front", "locked", "lockish"),
  entity("light.r_a", "A", "off", "rlo"),
  entity("sensor.t_ok", "T", "21.5", "rlo"),
  entity("sensor.t_big", "T", "1e308", "bigtemp"),
  entity("sensor.h_big", "H", "1e21", "bigtemp"),
  entity("light.b_a", "A", "off", "bigtemp"),
  entity("sensor.t_empty", "T", "", "emptytemp"),
  entity("sensor.h_neg", "H", "-5", "emptytemp"),
  entity("sensor.t_hex", "T", "0x1F", "hextemp"),
  entity("sensor.t_exp", "T", "1e3", "exptemp"),
  entity("light.long_a", "A", "off", "long"),
  entity("light.spoof_a", "A", "off", "spoof"),
  entity("light.s_a", "A", "on", "stale"),
  entity("sensor.n_t", "T", "20", "numbers"),
  entity("sensor.n_h", "H", "50", "numbers"),
  entity("light.n_a", "A", "off", "numbers"),
  entity("sensor.h_ok", "H", "48", "dead"),
  entity("light.d_a", "A", "unavailable", "dead", {}, "unavailable"),
  entity("light.d_b", "B", "off", "dead"),
  entity("binary_sensor.smoke", "Smoke", "unavailable", "smoke", { device_class: "smoke" }, "unavailable"),
  entity("light.sm_a", "A", "off", "smoke"),
  ...Array.from({ length: 40 }, (_, i) => entity(`light.many_${i}`, `L${i}`, "off", "many")),
];
const house: DemoHouse = {
  id: "default",
  seed: 1,
  floors: [],
  areas,
  devices: [],
  entities,
  history: () => {
    throw new Error("no history");
  },
};

// A clock I can hold, so that "connected but still stale" lasts as long as I need.
let held = false;
const queue: (() => void)[] = [];
const clock: Clock = {
  now: () => Date.now(),
  setTimeout: (cb, ms) => {
    if (held) {
      queue.push(cb);
      return null;
    }
    return window.setTimeout(cb, ms);
  },
  clearTimeout: (h) => window.clearTimeout(h as number),
};
const query = new URLSearchParams(location.search);
const network = new URLSearchParams(location.search).get("network") === "slow" ? "slow" : "normal";
const source = createDemoSource(house, network, clock);
const calls: string[] = [];
const behaviour = new Map<string, string>();
const results: string[] = [];
const watched = {
  ...source,
  call: (action: Parameters<typeof source.call>[0]) => {
    calls.push(`${action.entityId} ${action.service}`);
    const how = behaviour.get(action.entityId) ?? behaviour.get("*");
    if (how === "hang") return new Promise<void>(() => undefined);
    if (how === "throw") throw new Error("thrown before a promise exists");
    if (how === "reject-nothing") return Promise.reject(undefined);
    if (how === "not-a-promise") return undefined as never;
    return source.call(action).then(
      () => {
        results.push(`${action.entityId} ok`);
      },
      (error: { code?: string }) => {
        results.push(`${action.entityId} ${error.code}`);
        throw error;
      },
    );
  },
};
const root = document.createElement("div");
const sheet = document.createElement("style");
sheet.textContent = String(themeStyles.cssText).replace(/:host/g, ":root");
document.head.appendChild(sheet);
root.style.cssText = `display:grid;grid-template-columns:repeat(3,${Number(query.get("w")) || 260}px);gap:12px;padding:16px;background:#000`;
document.body.appendChild(root);
const tiles = new Map<string, HTMLElement>();
for (const a of areas) {
  const tile = document.createElement("snugboard-room-tile") as HTMLElement & {
    home?: HomeSnapshot;
    source?: unknown;
    areaId: string;
  };
  tile.areaId = a.id;
  (tile as unknown as { language: string }).language = query.get("lang") ?? "en";
  tile.source = watched;
  tiles.set(a.id, tile);
  root.appendChild(tile);
}
let latest: HomeSnapshot | undefined;
source.subscribe((home) => {
  latest = home;
  for (const tile of tiles.values()) (tile as { home?: HomeSnapshot }).home = home;
});
Object.assign(window, {
  __t: {
    calls,
    results,
    behaviour,
    root,
    setHome: (value: HomeSnapshot | undefined, id: string) => {
      (tiles.get(id) as { home?: HomeSnapshot }).home = value;
    },
    latest: () => latest,
    tile: (id: string) => tiles.get(id),
    state: (id: string) => latest?.entities.get(id)?.state?.value,
    snapshot: () => ({ connection: latest?.connection, freshness: latest?.freshness }),
    hold: () => {
      held = true;
    },
    drop: () => source.dropConnection(),
    restore: () => source.restoreConnection(),
    release: () => {
      held = false;
      for (const cb of queue.splice(0)) cb();
    },
  },
});
