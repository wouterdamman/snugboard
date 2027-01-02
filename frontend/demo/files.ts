// The files of the demo: what the integration does with `export` and `import` (contract 2.7a), as far as
// somebody can see it. The rules themselves are in exchange.py; the container tests are about those.
import { personal } from "../src/edit/file.ts";
import { isLayer, type Layer, mapOf, ownRows, put } from "../src/edit/layers.ts";
import type { DemoHouse } from "./types.ts";

const EASIER = ["text_scale", "font", "high_contrast", "extra_labels", "reduce_motion"];
const KNOWN = [
  ...EASIER,
  "theme",
  "accent",
  "language",
  "rooms_order",
  "rooms",
  "items",
  "modules",
];
const MAX = 256 * 1024;

const refuse = (path: string, code: string): never => {
  throw { code: "invalid_settings", errors: [{ path, code, message: code }] };
};

const without = (settings: Layer, keys: readonly string[]): Layer =>
  keys.reduce((rest, key) => put(rest, key, undefined), settings);

/** Every room and thing of a layer with its name changed by `change`. */
function named(settings: Layer, change: (group: string, id: string, entry: Layer) => Layer): Layer {
  let next = settings;
  for (const group of ["rooms", "items"]) {
    let entries = mapOf(next[group]);
    for (const id of Object.keys(entries))
      entries = put(entries, id, change(group, id, mapOf(entries[id])));
    next = put(next, group, entries);
  }
  return next;
}

function withoutTitles(all: Layer): Layer {
  const media = mapOf(mapOf(all.modules).media);
  const settings =
    media.radio === undefined
      ? all
      : put(all, "modules", put(mapOf(all.modules), "media", put(media, "radio", undefined)));
  const rows = ownRows(settings);
  const keys = Object.keys(rows).filter((key) => mapOf(rows[key]).title !== undefined);
  if (keys.length === 0) return settings;
  const modules = mapOf(settings.modules);
  const kept = keys.reduce<Layer>(
    (all, key) => put(all, key, put(mapOf(all[key]), "title", undefined)),
    rows,
  );
  return put(settings, "modules", put(modules, "now", put(mapOf(modules.now), "rows", kept)));
}

export function exportFile(version: number, settings: Layer, data: Layer): unknown {
  let kept = without(settings, ["setup_done"]);
  if (data.accessibility !== true) kept = without(kept, EASIER);
  if (data.names !== true)
    kept = withoutTitles(named(kept, (_group, _id, entry) => put(entry, "name", undefined)));
  const left_out = [
    ...(data.accessibility === true ? [] : ["accessibility"]),
    ...(data.names === true ? [] : ["names"]),
  ];
  return {
    file: { snugboard_settings: version, left_out, settings: kept },
    name_count: personal(settings).names,
  };
}

export function importFile(version: number, now: Layer, house: DemoHouse, data: Layer): unknown {
  const text = String(data.text);
  if (text.length > MAX) refuse("", "too_large");
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    refuse("", "not_a_file");
  }
  if (!isLayer(file) || file.snugboard_settings === undefined) return refuse("", "not_a_file");
  const { snugboard_settings: from, left_out: left = ["accessibility", "names"] } = file;
  if (typeof from !== "number" || from < 3) return refuse("/snugboard_settings", "older");
  if (from > version) return refuse("/snugboard_settings", "newer");
  if (!isLayer(file.settings)) return refuse("", "wrong_type");
  let settings = file.settings;
  for (const key of Object.keys(settings))
    if (!KNOWN.includes(key)) refuse(`/${key}`, "unknown_key");
  const out = Array.isArray(left) ? left : [];
  // It says that names are left out: then a title is not from who made it (exchange.py).
  if (Array.isArray(file.left_out) && out.includes("names")) settings = withoutTitles(settings);
  if (now.setup_done !== undefined) settings = put(settings, "setup_done", now.setup_done);
  if (out.includes("accessibility"))
    for (const key of EASIER) settings = { [key]: now[key], ...settings };
  if (out.includes("names"))
    named(now, (group, id, entry) => {
      if (entry.name !== undefined) {
        const entries = mapOf(settings[group]);
        settings = put(
          settings,
          group,
          put(entries, id, { name: entry.name, ...mapOf(entries[id]) }),
        );
      }
      return entry;
    });
  settings = without(
    settings,
    Object.keys(settings).filter((key) => settings[key] === undefined),
  );
  const rooms = new Set(house.areas.map(({ id }) => id));
  const rows = ownRows(settings);
  const things = new Set(house.entities.map(({ id }) => id));
  const order = Array.isArray(settings.rooms_order) ? (settings.rooms_order as unknown[]) : [];
  const paths = [
    ...order.map((id, index) => (rooms.has(String(id)) ? "" : `/rooms_order/${index}`)),
    ...Object.keys(mapOf(settings.rooms)).map((id) => (rooms.has(id) ? "" : `/rooms/${id}`)),
    ...Object.keys(mapOf(settings.items)).map((id) => (things.has(id) ? "" : `/items/${id}`)),
    ...Object.keys(rows).map((key) => {
      const { entity } = mapOf(rows[key]);
      return entity === undefined || things.has(String(entity))
        ? ""
        : `/modules/now/rows/${key}/entity`;
    }),
  ];
  const warnings = paths
    .filter((path) => path !== "")
    .map((path) => ({ path, code: "unknown", message: "" }));
  return { settings, warnings, not_applied: [], saved: false, revision: 0 };
}
