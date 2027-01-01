// Which lists of Home a person opened or folded on this device (docs/contracts/3.2-modules.md, section 7). The lint
// (scripts/html-sinks-lib.mjs) allows browser storage here with this one key. What it holds is read as hostile
// input: anything but true and false is no choice. Blocked, full or missing storage never throws.

/** True: open. False: folded. Missing: as much as the screen has room for. */
export interface Folds {
  readonly now?: boolean | undefined;
  readonly controls?: boolean | undefined;
}

const choice = (value: unknown) => (typeof value === "boolean" ? value : undefined);

export function readFolds(): Folds {
  try {
    const kept = Object(JSON.parse(localStorage.getItem("snugboard.folds") as string));
    return { now: choice(kept.now), controls: choice(kept.controls) };
  } catch {
    return {};
  }
}

export function keepFolds(folds: Folds): void {
  try {
    localStorage.setItem("snugboard.folds", JSON.stringify(folds));
  } catch {
    // Then it counts until the page closes.
  }
}
