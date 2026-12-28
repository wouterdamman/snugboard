// Seeded random numbers (mulberry32). The same seed gives the same sequence on
// every machine. Nothing here reads the clock or Math.random, so demo houses
// and their history stay the same on every run.

export interface Random {
  /** A number in [0, 1). */
  next(): number;
  /** A whole number from `min` to `max`, both included. */
  int(min: number, max: number): number;
  /** One item of a non-empty array. */
  pick<T>(items: readonly T[]): T;
}

export function createRandom(seed: number): Random {
  let state = Math.trunc(seed) | 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    int(min: number, max: number): number {
      const low = Math.ceil(min);
      const high = Math.floor(max);
      if (!(high >= low)) throw new RangeError("int needs min <= max");
      return low + Math.floor(next() * (high - low + 1));
    },
    pick<T>(items: readonly T[]): T {
      if (items.length === 0) throw new RangeError("pick needs a non-empty array");
      const index = Math.min(items.length - 1, Math.floor(next() * items.length));
      return items[index] as T;
    },
  };
}
