// Which lists of Home a person opened or folded on this device (docs/contracts/3.2-modules.md, section 7). The lint
// (scripts/html-sinks-lib.mjs) allows browser storage here with this one key. What it holds is read as hostile
// input: anything but true and false is no choice. Blocked, full or missing storage never throws.
// Beside it stands how much fitted the last time, for that screen and that many things: numbers, and no name or id.
// The cards come after the first drawing, and only then is it known how high they are.
import type { Shown } from "./fit.ts";

/** True: open. False: folded. Missing: as much as the screen has room for. */
export interface Folds {
  readonly now?: boolean | undefined;
  readonly controls?: boolean | undefined;
}

const choice = (value: unknown) => (typeof value === "boolean" ? value : undefined);

const read = () => {
  try {
    return Object(JSON.parse(localStorage.getItem("snugboard.folds") as string));
  } catch {
    return {};
  }
};

const keep = (kept: object) => {
  try {
    localStorage.setItem("snugboard.folds", JSON.stringify(kept));
  } catch {
    // Then it counts until the page closes.
  }
};

export function readFolds(): Folds {
  const kept = read();
  return { now: choice(kept.now), controls: choice(kept.controls) };
}

export function keepFolds(folds: Folds): void {
  keep({ ...folds, fitted: read().fitted });
}

/** Everything is kept as null: JSON has no other word for it. */
const many = (value: unknown) =>
  value === null
    ? Number.POSITIVE_INFINITY
    : Number.isInteger(value) && (value as number) >= 0
      ? (value as number)
      : undefined;

/** What fitted the last time on the same screen. */
export function readFitted(screen: string): Shown | undefined {
  const { fitted } = read();
  if (!Array.isArray(fitted) || fitted[0] !== screen) return undefined;
  const now = many(fitted[1]);
  const controls = many(fitted[2]);
  return now === undefined || controls === undefined ? undefined : { now, controls };
}

export function keepFitted(screen: string, { now, controls }: Shown): void {
  const was = readFitted(screen);
  if (was?.now !== now || was.controls !== controls)
    keep({ ...readFolds(), fitted: [screen, now, controls] });
}
