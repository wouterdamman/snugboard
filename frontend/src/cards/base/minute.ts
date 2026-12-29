// One shared timer for the ages of all cards (contract 1.4 to 1.7, section 2). A page can hold
// hundreds of cards and none of them needs a timer of its own: they all listen here, once a minute.
// It runs only while somebody listens and the page is visible, and when the page becomes visible
// again it ticks at once, because a tablet that slept has old ages on screen. A listener only
// learns that a minute went by; what to do about it (a card redraws only when its sentence changed)
// is its own business.

export interface MinuteEnvironment {
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
  /** True while the page is in front of the person. */
  visible(): boolean;
  /** Calls `listener` when the page is shown or hidden. Returns the way to stop. */
  onVisibility(listener: () => void): () => void;
}

export const MINUTE_MS = 60_000;

export interface MinuteTimer {
  /** Calls `listener` once a minute. Returns the way to stop; safe to call twice. */
  subscribe(listener: () => void): () => void;
  /** How many listeners there are, for tests. */
  readonly size: number;
  /** True while a real timer runs, for tests. */
  readonly running: boolean;
}

export function createMinuteTimer(env: MinuteEnvironment): MinuteTimer {
  const listeners = new Set<() => void>();
  let handle: unknown = null;
  let stopWatching: (() => void) | null = null;

  function tick(): void {
    for (const listener of Array.from(listeners)) {
      try {
        listener();
      } catch {
        // one failing card must not stop the others
      }
    }
  }

  function stopTimer(): void {
    if (handle === null) return;
    env.clearInterval(handle);
    handle = null;
  }

  function sync(): void {
    if (listeners.size > 0 && env.visible()) {
      if (handle === null) handle = env.setInterval(tick, MINUTE_MS);
    } else {
      stopTimer();
    }
  }

  function onVisibility(): void {
    if (listeners.size === 0) return;
    const wasStopped = handle === null;
    sync();
    // Shown again: the ages on screen are from before, so they are updated at once.
    if (wasStopped && handle !== null) tick();
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (stopWatching === null) stopWatching = env.onVisibility(onVisibility);
      sync();
      return () => {
        if (!listeners.delete(listener)) return;
        if (listeners.size > 0) return;
        stopTimer();
        stopWatching?.();
        stopWatching = null;
      };
    },
    get size() {
      return listeners.size;
    },
    get running() {
      return handle !== null;
    },
  };
}

/** The timer of the page: the real timers and the visibility of the document. */
export const minuteTimer: MinuteTimer = createMinuteTimer({
  setInterval: (callback, ms) => setInterval(callback, ms),
  clearInterval: (handle) => clearInterval(handle as ReturnType<typeof setInterval>),
  visible: () => typeof document === "undefined" || document.visibilityState !== "hidden",
  onVisibility(listener) {
    if (typeof document === "undefined") return () => undefined;
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  },
});
