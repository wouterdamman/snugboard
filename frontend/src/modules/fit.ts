// How much of Now and of the controls shows (docs/contracts/3.2-modules.md, section 7): as much as the screen has
// room for. Pure: it gets heights and gives numbers. The rooms never give way, and a warning is never left out.

/** One thing of a list, as high as it was measured. */
export interface Piece {
  readonly height: number;
  /** It asks for a look: it always shows. */
  readonly warns: boolean;
}

export interface Pieces {
  readonly all: readonly Piece[];
  /** So many beside each other, with this much between them. */
  readonly columns: number;
  readonly gap: number;
  /** What stands around the list and never folds: its heading, and what is above it. */
  readonly around: number;
}

/** 1: everything under each other. 2: Now beside the rooms with the controls under them. 3: three columns. */
export type Columns = 1 | 2 | 3;

export interface Space {
  readonly columns: Columns;
  /** What the screen has for all of it. */
  readonly height: number;
  readonly rooms: number;
  readonly now: Pieces;
  readonly controls: Pieces;
  /** What a person chose wins: that list stays so, and only the other one gives way. */
  readonly chosen?: { readonly now?: number | undefined; readonly controls?: number | undefined };
}

/** So many things show in each list. The first ones, and every warning. */
export interface Shown {
  readonly now: number;
  readonly controls: number;
}

/** Now keeps so many. */
export const LEAST_NOW = 2;
/** Now gives way by so many at a time: on a phone two stand beside each other. */
const STEP_NOW = 2;

export const isShown = (place: number, count: number, piece: Pick<Piece, "warns">) =>
  place < count || piece.warns;

/** The smallest number for Now. Its warnings come first. */
export const leastOf = (now: readonly Pick<Piece, "warns">[]) =>
  Math.min(now.length, Math.max(LEAST_NOW, now.filter(({ warns }) => warns).length));

/** How high a list is when `count` of it shows. */
export function heightOf({ all, columns, gap, around }: Pieces, count: number): number {
  const shown = all.filter((piece, place) => isShown(place, count, piece));
  let sum = 0;
  for (let at = 0; at < shown.length; at += columns)
    sum +=
      Math.max(...shown.slice(at, at + columns).map(({ height }) => height)) + (at > 0 ? gap : 0);
  return around + sum;
}

/** First the controls give way, one by one from the last. Then Now, two at a time. */
export function fit({ columns, height, rooms, now, controls, chosen = {} }: Space): Shown {
  let some = chosen.now ?? now.all.length;
  let few = chosen.controls ?? controls.all.length;
  const left = () => heightOf(now, some);
  const side = () => heightOf(controls, few);
  const least = chosen.now ?? leastOf(now.all);
  const fewest = chosen.controls ?? 0;
  const fewer = () => {
    // To an even number: two beside each other leave no hole.
    some = Math.max(least, (Math.ceil(some / STEP_NOW) - 1) * STEP_NOW);
  };
  if (columns === 1) {
    const total = () => left() + rooms + side();
    while (few > fewest && total() > height) few -= 1;
    while (some > least && total() > height) fewer();
  } else {
    // Each column by itself. The page is as high as its rooms at least, so up to there nothing is gained.
    const most = Math.max(height, rooms);
    const above = columns === 2 ? rooms : 0;
    while (few > fewest && above + side() > most) few -= 1;
    while (some > least && left() > most) fewer();
  }
  return { now: some, controls: few };
}
