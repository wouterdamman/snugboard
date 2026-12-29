// The one place that uses browser storage (contract 1.8, section 1; threat T10). It keeps one value,
// the screen choice of this device, under one key. The lint (scripts/html-sinks-lib.mjs) refuses
// browser storage in every other file, and here every use must name the key as a plain string.
//
// Storage is not a settings layer (PROJECT.md 3.1). What it holds is read as hostile input: anything
// but the four words is `auto`. Blocked, full or missing storage never throws: the caller keeps the
// choice in memory until the page closes.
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
