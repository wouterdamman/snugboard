// The slider of a whole group (docs/contracts/3.3c-media.md, section 4). Pure. The slider is the average of the
// speakers. Everything is counted from the volumes at the start of a movement, never from the last step or from
// what a speaker answered: so going back gives the old volumes, and rounding never adds up.

/**
 * Guesses, until somebody tried it with real speakers. So long after it was asked, every volume that a speaker
 * reports counts as its answer. After that it does within so many percent: speakers round.
 */
export const TRIAL = { answerMs: 5000, samePercent: 3 } as const;

/** Whole percents, by speaker. */
export type Volumes = ReadonlyMap<string, number>;

export const averageOf = (volumes: Volumes): number =>
  volumes.size === 0
    ? 0
    : Math.round(Array.from(volumes.values()).reduce((sum, one) => sum + one, 0) / volumes.size);

const held = (volume: number) => Math.min(100, Math.max(0, volume));

/** What each speaker gets when the slider says `target`: the same step for all, and then their average is `target`. */
export function volumesAt(start: Volumes, target: number): Volumes {
  const goal = held(Math.round(target));
  if (start.size === 0 || goal === averageOf(start)) return start;
  const all = Array.from(start);
  const total = goal * all.length;
  // Who is at an end stays there and the others go on, so the step is looked for by halves.
  let low = -100;
  let high = 100;
  for (let turn = 0; turn < 40; turn += 1) {
    const step = (low + high) / 2;
    if (all.reduce((sum, [, one]) => sum + held(one + step), 0) < total) low = step;
    else high = step;
  }
  // Whole percents that add up: the ones that lose most by rounding down get one more.
  const exact = all.map(([id, one]) => ({ id, to: Number(held(one + high).toFixed(6)) }));
  const levels = new Map(exact.map(({ id, to }) => [id, Math.floor(to)]));
  let left = total - Array.from(levels.values()).reduce((sum, one) => sum + one, 0);
  for (const { id, to } of [...exact].sort((a, b) => (b.to % 1) - (a.to % 1))) {
    if (left <= 0) break;
    if (to % 1 === 0) continue;
    levels.set(id, Math.floor(to) + 1);
    left -= 1;
  }
  return levels;
}

/** One movement of the slider: from the first touch or key until it ends. */
export class Movement {
  private start: Volumes;
  private readonly asked = new Map<string, { readonly volume: number; readonly at: number }>();
  /** Where the slider was put. */
  target: number;

  constructor(volumes: Volumes) {
    this.start = new Map(volumes);
    this.target = averageOf(volumes);
  }

  /** What each speaker should have at `target`, without those that are gone. */
  volumesFor(target: number): Volumes {
    return volumesAt(this.start, target);
  }

  /** The slider was put at `target`. Gives who must get another volume than the last one asked. */
  ask(target: number, now: number): Volumes {
    this.target = target;
    const next = new Map<string, number>();
    for (const [id, volume] of Array.from(this.volumesFor(target))) {
      if (volume === (this.asked.get(id)?.volume ?? this.start.get(id))) continue;
      next.set(id, volume);
      this.asked.set(id, { volume, at: now });
    }
    return next;
  }

  /**
   * What the speakers report now. One that is gone takes no part any more; one that is new waits for the next
   * movement. False: it is over, because somebody else changed a volume or fewer than two are left.
   */
  goesOn(volumes: Volumes, now: number): boolean {
    this.start = new Map(Array.from(this.start).filter(([id]) => volumes.has(id)));
    if (this.start.size < 2) return false;
    return Array.from(this.start).every(([id, volume]) => {
      const asked = this.asked.get(id);
      return (
        (asked !== undefined && now - asked.at <= TRIAL.answerMs) ||
        Math.abs((volumes.get(id) as number) - (asked?.volume ?? volume)) <= TRIAL.samePercent
      );
    });
  }
}
