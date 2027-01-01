// A key that somebody holds (contract 3.3b, section 4). The next one only goes after the answer to the one
// before, so nothing waits in a row and nothing comes after the release. Pure: the clock can be replaced.

/** From the first to the second, and then at least from one to the next. */
export const FIRST_MS = 500;
export const GAP_MS = 250;
/** Nobody holds a key for longer on purpose. */
export const LONGEST_MS = 10_000;
/** So many short taps can be on their way. */
export const FLYING = 3;

export interface HoldClock {
  now(): number;
  set(act: () => void, ms: number): unknown;
  clear(timer: unknown): void;
}

const systemClock: HoldClock = {
  now: () => performance.now(),
  set: (act, ms) => setTimeout(act, ms),
  clear: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
};

export class Hold {
  private run = 0;
  private flying = 0;
  private timer: unknown;
  private readonly clock: HoldClock;

  constructor(clock: HoldClock = systemClock) {
    this.clock = clock;
  }

  /** Sends at once, and again while it is held when `repeats`. `send` says whether it went well: if not, it stops. */
  press(send: () => Promise<boolean>, repeats: boolean): void {
    this.stop();
    const { clock, run } = this;
    const began = clock.now();
    const once = async (): Promise<boolean> => {
      if (this.flying >= FLYING) return false;
      this.flying += 1;
      try {
        return await send();
      } catch {
        return false;
      } finally {
        this.flying -= 1;
      }
    };
    const follow = async (sent: Promise<boolean>, pause: number): Promise<void> => {
      const at = clock.now();
      if (!(await sent) || run !== this.run) return;
      this.timer = clock.set(
        () => {
          if (run === this.run && clock.now() - began < LONGEST_MS) void follow(once(), GAP_MS);
        },
        Math.max(0, pause - (clock.now() - at)),
      );
    };
    const first = once();
    if (repeats) void follow(first, FIRST_MS);
  }

  /** Released, or there is a reason to stop. What is on its way is on its way; nothing follows. */
  stop(): void {
    this.run += 1;
    this.clock.clear(this.timer);
  }
}
