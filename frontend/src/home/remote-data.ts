// The TVs that can have a remote, and the names of their keys (contract 3.3b, section 1). Fixed lists from the
// documentation of each integration of Home Assistant, which the contract names. Nothing from a house, a file or
// an address can add a name: a source refuses every other one (home/control-data.ts). Pure.
import type { Entity } from "./types.ts";

export const KEYS = ["up", "down", "left", "right", "ok", "back", "home"] as const;
export type RemoteKey = (typeof KEYS)[number];

/** By integration, in the order of KEYS. */
const COMMANDS: ReadonlyMap<unknown, readonly string[]> = new Map(
  Object.entries({
    androidtv_remote: "DPAD_UP DPAD_DOWN DPAD_LEFT DPAD_RIGHT DPAD_CENTER BACK HOME",
    samsungtv: "KEY_UP KEY_DOWN KEY_LEFT KEY_RIGHT KEY_ENTER KEY_RETURN KEY_HOME",
    webostv: "UP DOWN LEFT RIGHT ENTER BACK HOME",
    braviatv: "Up Down Left Right Confirm Return Home",
    philips_js: "CursorUp CursorDown CursorLeft CursorRight Confirm Back Home",
    roku: "up down left right select back home",
    apple_tv: "up down left right select menu home",
  }).map(([platform, names]) => [platform, names.split(" ")]),
);

/** The one integration without a remote of its own: the TV itself takes the keys, with `webostv.button`. */
const BY_ITSELF = "webostv";

/** What this entity can be sent, in the order of KEYS. Null: no key at all. */
export function commandsOf(entity: Entity): readonly string[] | null {
  const domain = entity.platform === BY_ITSELF ? "media_player" : "remote";
  return entity.domain === domain ? (COMMANDS.get(entity.platform) ?? null) : null;
}

/** What takes the keys of this TV: itself, or the remote of the same device and the same integration. */
export function receiverOf(
  tv: Entity | undefined,
  entities: ReadonlyMap<string, Entity>,
): Entity | null {
  if (tv?.domain !== "media_player") return null;
  if (commandsOf(tv) !== null) return tv;
  if (tv.deviceId === null) return null;
  for (const entity of Array.from(entities.values()))
    if (
      entity.deviceId === tv.deviceId &&
      entity.platform === tv.platform &&
      commandsOf(entity) !== null
    )
      return entity;
  return null;
}

/** So many sources of one TV are offered. */
const MAX_LISTED = 200;
/** What the entity lists itself: its sources or its apps, each once, exactly as it writes them. */
export function listedBy(entity: Entity, key: "source_list" | "activity_list"): readonly string[] {
  const list = entity.state?.attributes.get(key);
  return Array.isArray(list)
    ? Array.from(
        new Set(
          list.filter((text) => typeof text === "string" && text !== "" && text.length <= 255),
        ),
      ).slice(0, MAX_LISTED)
    : [];
}
