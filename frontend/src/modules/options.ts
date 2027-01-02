// What somebody chose for the modules (docs/contracts/3.2-modules.md). Pure. The layers are hostile: they
// can come from a file. Only the names and options below exist, what has the wrong type is as if it was
// not there, and ids and states are only ever compared. Nothing in here can say anything about safety.
export const MODULES = ["greeting", "now", "controls", "media", "energy", "remote"] as const;
export type ModuleName = (typeof MODULES)[number];

/** What a tap on a row can open. Nothing else exists: no link and no action. */
export const OPENS = ["room", "lamps", "climate", "security", "details"] as const;
export type Opens = (typeof OPENS)[number];

/** The signs that a row can have. A person chooses one, or it follows from the thing (modules/signs.ts). */
export const SIGNS = [
  "washer",
  "dishwasher",
  "car",
  "bin",
  "tv",
  "music",
  "light",
  "power",
  "heat",
  "water",
  "vacuum",
  "door",
  "motion",
  "print",
  "clock",
  "other",
] as const;
export type Sign = (typeof SIGNS)[number];

export interface NowRow {
  readonly key: string;
  readonly entity: string;
  readonly is: readonly string[] | undefined;
  readonly isNot: readonly string[] | undefined;
  readonly above: number | undefined;
  readonly below: number | undefined;
  readonly title: string | undefined;
  readonly textFrom: string | undefined;
  readonly open: Opens | undefined;
  readonly room: string | undefined;
  readonly icon: Sign | undefined;
  readonly always: boolean;
}

/** What the block on Home shows. The remote of a TV and the
 * page of the speakers are not in it: those read HomeSettings.remotes and HomeSettings.media. */
export interface ModuleOptions {
  /** Null: this module is off. */
  readonly greeting: { readonly weather: readonly string[] } | null;
  readonly now: { readonly lamps: boolean; readonly rows: readonly NowRow[] } | null;
  /** What can be operated from Home, in this order, and a row that turns all the lamps off after it. */
  readonly controls: { readonly items: readonly string[]; readonly lamps: boolean } | null;
}

/** No home that we know needs more, and a file can have thousands. */
export const MAX_ROWS = 200;

/** One field that the object itself has. `__proto__` and `constructor` are names like any other. */
export const own = (from: unknown, key: string): unknown =>
  typeof from === "object" && from !== null && Object.prototype.hasOwnProperty.call(from, key)
    ? (from as Record<string, unknown>)[key]
    : undefined;

const texts = (value: unknown): readonly string[] | undefined =>
  Array.isArray(value)
    ? value.slice(0, MAX_ROWS).filter((text): text is string => typeof text === "string")
    : undefined;
const yes = (value: unknown) => (typeof value === "boolean" ? value : undefined);
const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const number = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** The highest layer that says something decides. */
const last = <T>(
  layers: readonly unknown[],
  key: string,
  read: (value: unknown) => T | undefined,
): T | undefined =>
  layers.reduce<T | undefined>((below, layer) => read(own(layer, key)) ?? below, undefined);

function rowOf(key: string, layers: readonly unknown[]): (NowRow & { hidden: boolean }) | null {
  // What the house always shows is not for a higher layer to change. The house is the lowest layer, and
  // only there it counts: in the settings of a person it is as if it is not there.
  const at = own(layers[0], "always") === true ? 0 : -1;
  const said = at < 0 ? layers : layers.slice(0, at + 1);
  const entity = last(said, "entity", text);
  if (entity === undefined) return null;
  return {
    key,
    entity,
    is: last(said, "is", texts),
    isNot: last(said, "is_not", texts),
    above: last(said, "above", number),
    below: last(said, "below", number),
    title: last(said, "title", text),
    textFrom: last(said, "text_from", text),
    open: last(said, "open", (value) => OPENS.find((name) => name === value)),
    room: last(said, "room", text),
    icon: last(said, "icon", (value) => SIGNS.find((name) => name === value)),
    always: at >= 0,
    hidden: at < 0 && last(said, "hidden", yes) === true,
  };
}

/** Every row, also a hidden one: these first, then the others in the order of the layers. */
export function rowsOf(layers: readonly unknown[]): readonly (NowRow & { hidden: boolean })[] {
  const now = layers.map((layer) => own(layer, "now"));
  const keys = new Set<string>();
  for (const layer of [...now].reverse())
    for (const key of texts(own(layer, "rows_order")) ?? []) keys.add(key);
  const known = new Set<string>();
  for (const layer of now)
    for (const key of Object.keys(Object(own(layer, "rows")))) {
      known.add(key);
      keys.add(key);
    }
  return Array.from(keys)
    .filter((key) => known.has(key))
    .slice(0, MAX_ROWS)
    .map((key) =>
      rowOf(
        key,
        now.map((layer) => own(own(layer, "rows"), key)),
      ),
    )
    .filter((row): row is NowRow & { hidden: boolean } => row !== null);
}

/** `layers`: what each layer says under `modules`, the lowest first. */
export function moduleOptions(layers: readonly unknown[]): ModuleOptions {
  const of = (name: ModuleName) => layers.map((layer) => own(layer, name));
  const on = (name: ModuleName) => last(of(name), "on", yes) === true;
  const rows = rowsOf(layers).filter(({ hidden }) => !hidden);
  // The house can say that a row always shows. Then a person who turned Now off still has that one.
  const always = of("now").some((layer) => own(layer, "on") === true)
    ? rows.filter((row) => row.always)
    : [];
  return {
    greeting: on("greeting") ? { weather: last(of("greeting"), "weather", texts) ?? [] } : null,
    now: on("now")
      ? {
          lamps: last(of("now"), "lamps", yes) === true,
          rows: [...rows.filter((row) => row.always), ...rows.filter((row) => !row.always)],
        }
      : always.length > 0
        ? { lamps: false, rows: always }
        : null,
    controls: on("controls")
      ? {
          items: last(of("controls"), "items", texts) ?? [],
          lamps: last(of("controls"), "lamps", yes) === true,
        }
      : null,
  };
}
