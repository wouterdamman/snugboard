import type {
  DemoHouseId,
  DemoLanguage,
  DemoNetwork,
  DemoParams,
  DemoScreen,
  DemoTheme,
  DemoView,
} from "./types.ts";

const HOUSES: readonly DemoHouseId[] = ["default", "small", "empty", "huge", "hostile"];
const NETWORKS: readonly DemoNetwork[] = ["normal", "slow", "offline", "dropping"];
const THEMES: readonly DemoTheme[] = ["black", "grey", "white", "pastel"];
const LANGUAGES: readonly DemoLanguage[] = ["en", "nl"];
const VIEWS: readonly DemoView[] = ["tiles", "list", "cards"];
const SCREENS: readonly DemoScreen[] = ["auto", "phone", "tablet", "desktop"];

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
  };
}

/**
 * The room page of the demo: `?room=<area id>`. The id is data from the address, so it is never
 * trusted: the page looks it up in the snapshot and shows "not found" for an id it does not know.
 */
export function parseRoom(search: string): string | null {
  return new URLSearchParams(search).get("room");
}
