// The one place that uses browser storage (contract 1.8, section 1; threats T10 and T51). It keeps two
// values, each under its own key: the screen choice of this device, and the look that the last person
// chose for themselves (decision 0039). The lint (scripts/html-sinks-lib.mjs) refuses browser storage in
// every other file, and here every use must name the key as a plain string.
//
// Storage is not a settings layer (PROJECT.md 3.1): the integration decides. What it holds is read as
// hostile input: anything but the four words is `auto`, and of a look only the known keys are read.
// Blocked, full or missing storage never throws: the caller goes on without it.
import { LOOK_KEYS } from "../design/look.ts";
import { parseScreenChoice, type ScreenChoice } from "./screen.ts";

/** The key. It is repeated as a string in every call below, because the lint wants it spelled out. */
export const SCREEN_KEY = "snugboard.screen";

/** The choice kept on this device. `auto` when nothing is kept or storage cannot be read. */
export function readScreenChoice(): ScreenChoice {
  try {
    return parseScreenChoice(localStorage.getItem("snugboard.screen"));
  } catch {
    return "auto";
  }
}

/** Keeps the choice. False when storage is blocked or full; nothing else happens then. */
export function writeScreenChoice(choice: ScreenChoice): boolean {
  try {
    localStorage.setItem("snugboard.screen", choice);
    return true;
  } catch {
    return false;
  }
}

/**
 * Calls `listener` with the new choice when another tab changes it, and returns the way to stop.
 * Only the one key counts (a `null` key means the whole storage was cleared).
 */
export function watchScreenChoice(listener: (choice: ScreenChoice) => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== SCREEN_KEY) return;
    listener(readScreenChoice());
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

/**
 * The look that this person chose for themselves, as it was the last time: a layer of settings with only
 * the keys of a look, for the first draw. Nothing when it is of somebody else. The values are not
 * checked here: `lookOf` does that for every layer.
 */
export function readOwnLook(user: unknown): unknown {
  try {
    const [owner, look] = JSON.parse(localStorage.getItem("snugboard.look") as string);
    // Only the known keys: anything else could hide a room or change the order.
    return owner === user ? JSON.parse(JSON.stringify(JSON.parse(look), LOOK_KEYS)) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Keeps the look out of the layer of a person. Without a choice of their own nothing stays, not of
 * anybody else either.
 */
export function keepOwnLook(user: unknown, layer: unknown): void {
  const look = JSON.stringify(layer, LOOK_KEYS);
  try {
    if (typeof user === "string" && look !== "{}")
      localStorage.setItem("snugboard.look", JSON.stringify([user, look]));
    else localStorage.removeItem("snugboard.look");
  } catch {
    // The next first draw has the look of the house then.
  }
}
