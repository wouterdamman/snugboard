// What a file with settings has and what it changes, as plain data (docs/contracts/2.7b-file-page.md).
// Pure. Ids and names are hostile input: they are compared and given back, never turned into anything.
import {
  isLayer,
  type Layer,
  LOOK_KEYS,
  mapOf,
  own,
  ownRows,
  SAFETY_LISTS,
  same,
} from "./layers.ts";
import { HOURS_KEY } from "./safety.ts";

/** What makes a dashboard easier to read says something about a person (threat T51). */
const EASIER_KEYS: readonly string[] = [
  "text_scale",
  "font",
  "high_contrast",
  "extra_labels",
  "reduce_motion",
];
const GROUPS = ["rooms", "items"] as const;
export type Group = (typeof GROUPS)[number];

/** A longer text is no file of ours. The integration has the same limit. */
export const MAX_FILE = 256 * 1024;

/** What a layer has that can say something about a person. */
export function personal(settings: Layer): { readonly names: number; readonly easier: boolean } {
  // A source that somebody called radio can be a favourite with a name in it.
  const radio = own(mapOf(mapOf(settings.modules).media), "radio");
  let names = Array.isArray(radio) ? radio.length : 0;
  const has = (entry: unknown, key: string) => own(mapOf(entry), key) !== undefined;
  for (const group of GROUPS)
    for (const entry of Object.values(mapOf(own(settings, group))))
      if (has(entry, "name")) names += 1;
  for (const row of Object.values(ownRows(settings))) if (has(row, "title")) names += 1;
  return { names, easier: EASIER_KEYS.some((key) => own(settings, key) !== undefined) };
}

export interface Renamed {
  readonly group: Group;
  readonly id: string;
  /** Null: the name in Home Assistant again. */
  readonly name: string | null;
}

/** What somebody will see that is different. */
export interface FileChanges {
  readonly look: boolean;
  readonly order: boolean;
  /** What stands on top of Home. */
  readonly modules: boolean;
  readonly hidden: Readonly<Record<Group, readonly string[]>>;
  readonly shown: Readonly<Record<Group, readonly string[]>>;
  readonly renamed: readonly Renamed[];
  /** The rooms with other things on their page. */
  readonly pages: readonly string[];
}

/** From `before` to `after`, both on top of the same layer `below`. */
export function fileChanges(before: Layer, after: Layer, below: Layer): FileChanges {
  const at = (layer: Layer, path: readonly string[]): unknown =>
    path.reduce<unknown>((value, key) => own(mapOf(value), key), layer);
  const pair = (...path: string[]) =>
    [before, after].map((layer) => at(layer, path) ?? at(below, path)) as [unknown, unknown];
  const differs = (...path: string[]): boolean => !same(...pair(...path));
  const hidden: Record<Group, string[]> = { rooms: [], items: [] };
  const shown: Record<Group, string[]> = { rooms: [], items: [] };
  const renamed: Renamed[] = [];
  const pages: string[] = [];
  for (const group of GROUPS) {
    const ids = [before, after].map((layer) => Object.keys(mapOf(own(layer, group))));
    for (const id of new Set(([] as string[]).concat(...ids))) {
      const [was, is] = pair(group, id, "hidden").map((value) => value === true);
      if (was !== is) (is ? hidden : shown)[group].push(id);
      const [, name] = pair(group, id, "name");
      if (differs(group, id, "name"))
        renamed.push({ group, id, name: typeof name === "string" ? name : null });
      if (
        group === "rooms" &&
        ["items_order", "extra_items", "in_use_by"].some((key) => differs(group, id, key))
      )
        pages.push(id);
    }
  }
  return {
    look: LOOK_KEYS.some((key) => differs(key)),
    order: differs("rooms_order"),
    modules: differs("modules"),
    hidden,
    shown,
    renamed,
    pages,
  };
}

/**
 * The ids that this home does not have. A warning of the integration names a place: an entry of a list,
 * or a key. Each id once.
 */
export function missingIds(settings: Layer, warnings: unknown): readonly string[] {
  const ids = (Array.isArray(warnings) ? (warnings as unknown[]) : []).map((warning) => {
    const path = isLayer(warning) ? warning.path : undefined;
    if (typeof path !== "string") return "";
    const keys = path
      .split("/")
      .slice(1)
      .map((key) => key.replace(/~1/g, "/").replace(/~0/g, "~"));
    const value = keys.reduce<unknown>(
      (from, key) => (Array.isArray(from) ? from[Number(key)] : own(mapOf(from), key)),
      settings,
    );
    return typeof value === "string" ? value : (keys[keys.length - 1] ?? "");
  });
  return Array.from(new Set(ids)).filter((id) => id !== "");
}

export type FileProblem = "notAFile" | "newer" | "tooLarge" | "safety" | "settings";

/** Why the integration does not take a file. Null: it is not about the file. */
export function wrongWith(
  error: unknown,
): { readonly problem: FileProblem; readonly places: readonly string[] } | null {
  if (!isLayer(error) || error.code !== "invalid_settings" || !Array.isArray(error.errors))
    return null;
  const errors = (error.errors as unknown[]).filter(isLayer);
  const places = errors.map(({ path }) => (typeof path === "string" ? path : ""));
  const codes = errors.map(({ code }) => code);
  const top = places.map((place) => place.split("/")[1] ?? "");
  const safety: readonly string[] = [...SAFETY_LISTS, HOURS_KEY];
  const problem: FileProblem = codes.includes("newer")
    ? "newer"
    : codes.includes("too_large")
      ? "tooLarge"
      : codes.some((code) => code === "not_a_file" || code === "older") ||
          top.some((key) => key === "snugboard_settings" || key === "left_out") ||
          places.every((place) => place === "")
        ? "notAFile"
        : top.some((key) => safety.includes(key))
          ? "safety"
          : "settings";
  return { problem, places: places.filter((place) => place !== "") };
}
