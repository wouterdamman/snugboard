import { type Address, HOME, idAddress, parsePath, roomAddress } from "../src/app/address.ts";
import type {
  DemoHouseId,
  DemoLanguage,
  DemoNetwork,
  DemoParams,
  DemoSaves,
  DemoScreen,
  DemoSettings,
  DemoTheme,
  DemoView,
} from "./types.ts";

const HOUSES: readonly DemoHouseId[] = ["default", "small", "empty", "huge", "hostile", "family"];
const NETWORKS: readonly DemoNetwork[] = ["normal", "slow", "offline", "dropping"];
const THEMES: readonly DemoTheme[] = ["black", "grey", "white", "pastel"];
const LANGUAGES: readonly DemoLanguage[] = ["en", "nl"];
const VIEWS: readonly DemoView[] = ["tiles", "list", "cards"];
const SCREENS: readonly DemoScreen[] = ["auto", "phone", "tablet", "desktop"];
const SETTINGS: readonly DemoSettings[] = [
  "none",
  "example",
  "hidden",
  "safety",
  "unread",
  "lost",
  "copy",
  "room",
  "new",
  "modules",
  "controls",
  "remote",
  "media",
  "energy",
  "energy-grid",
  "energy-meters",
  "energy-sun",
  "energy-battery",
  "energy-own",
  "energy-silent",
  "energy-none",
];
const SAVES: readonly DemoSaves[] = ["work", "conflict", "silent", "fast", "disk"];
/** The choices of the bar. */
export const BAR_KEYS = ["house", "network", "theme", "lang", "view", "screen"] as const;

/** Choices that are only in the address. They stay in it when the page changes, unless they say nothing. */
export const QUIET_KEYS = { settings: "none", saves: "work" } as const;

export const DEMO_HOUSES = HOUSES;
export const DEMO_NETWORKS = NETWORKS;
export const DEMO_THEMES = THEMES;
export const DEMO_LANGUAGES = LANGUAGES;
export const DEMO_VIEWS = VIEWS;
export const DEMO_SCREENS = SCREENS;

function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  // `includes` on a fixed list: an address such as `?house=__proto__` falls back.
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

/**
 * Reads the address of the demo page. Never throws: a missing, unknown or
 * repeated value falls back to the default (the first one wins).
 * `search` is `location.search`.
 */
export function parseDemoParams(search: string): DemoParams {
  const query = new URLSearchParams(search);
  return {
    house: pick(query.get("house"), HOUSES, "default"),
    network: pick(query.get("network"), NETWORKS, "normal"),
    theme: pick(query.get("theme"), THEMES, "black"),
    lang: pick(query.get("lang"), LANGUAGES, "en"),
    view: pick(query.get("view"), VIEWS, "tiles"),
    screen: pick(query.get("screen"), SCREENS, "auto"),
    settings: pick(query.get("settings"), SETTINGS, "none"),
    saves: pick(query.get("saves"), SAVES, "work"),
  };
}

/**
 * The open page of the demo: `?room=<area id>`, `?page=lamps` and so on, in the forms of the panel. The
 * address is never trusted: an unknown page and an unknown room say "not found".
 */
export function parseAddress(search: string): Address {
  const query = new URLSearchParams(search);
  const room = query.get("room");
  if (room !== null) return roomAddress(room);
  const tv = query.get("tv");
  if (tv !== null) return idAddress("remote", tv);
  const page = query.get("page");
  return page === null ? HOME : parsePath(`/${page}`);
}

/** Writes every choice into a new query. */
export function choicesQuery(params: DemoParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const key of BAR_KEYS) query.set(key, params[key]);
  for (const key of ["settings", "saves"] as const)
    if (params[key] !== QUIET_KEYS[key]) query.set(key, params[key]);
  return query;
}

/** Writes the open page into a query. */
export function addressQuery(query: URLSearchParams, address: Address): void {
  if (address.page === "room") query.set("room", address.id);
  else if (address.page === "remote") query.set("tv", address.id);
  else if (address.page !== "home" && address.page !== "unknown") query.set("page", address.page);
}
