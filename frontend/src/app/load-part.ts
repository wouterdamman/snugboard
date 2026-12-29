// Loads a part of the page that is a separate file (contract 1.9, section 7). Pure: no Lit, no
// page, so that it can sit in the first load and a test can run it without a browser.

/** How long a part may take before the page says that it did not arrive. */
export const PART_TIMEOUT_MS = 15_000;

/**
 * `failed`: the file did not arrive, asking again can help. `broken`: only opening the page again can
 * help. The file is not whole or not ours, and a browser keeps such a file; or it never answered,
 * and a browser that is asked again waits for the same answer.
 */
export type PartResult = "ready" | "failed" | "broken";

/** The clock of loadPart. A test replaces it. */
export interface PartTimers {
  set(callback: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

export interface PartOptions {
  readonly timers?: PartTimers;
  /**
   * Called when a part arrives and is right after the call already said "broken" because of the
   * time limit. The page draws it then.
   */
  readonly onLate?: () => void;
}

const systemTimers: PartTimers = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

// One import at a time per importer. Keep the importer in a constant (not a new arrow at every
// call), or two calls are two imports. The browser itself fetches a file once either way.
const inFlight = new WeakMap<object, Promise<PartResult>>();

/**
 * Imports a part and says "ready", "failed" or "broken", never anything else, and never waits longer
 * than `timeoutMs`.
 * - Missing (404, no connection): the import rejects with a TypeError, "failed".
 * - Cut off or damaged: the import rejects with another error (a SyntaxError), "broken".
 * - Empty or wrong: the import succeeds but `isRight(module)` says no, or throws: "broken".
 * - Never answers: "broken" after `timeoutMs`; if it arrives later and is right, `onLate` is called.
 * - Two calls at the same time share one import. After a failure the next call tries again (a
 *   browser may remember a failed file until the page is opened again, so the page also offers
 *   "Reload the page").
 */
export function loadPart<M>(
  importer: () => Promise<M>,
  isRight: (module: M) => boolean,
  timeoutMs: number = PART_TIMEOUT_MS,
  options: PartOptions = {},
): Promise<PartResult> {
  const running = inFlight.get(importer);
  if (running !== undefined) return running;
  const timers = options.timers ?? systemTimers;
  const limit = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : PART_TIMEOUT_MS;
  let answered = false;
  let result: Promise<PartResult> | undefined;
  result = new Promise<PartResult>((resolve) => {
    const answer = (value: PartResult): void => {
      if (answered) return;
      answered = true;
      timers.clear(handle);
      if (result !== undefined && inFlight.get(importer) === result) inFlight.delete(importer);
      resolve(value);
    };
    const handle = timers.set(() => answer("broken"), limit);
    const verdict = (module: M): boolean => {
      try {
        return isRight(module);
      } catch {
        return false;
      }
    };
    let pending: Promise<M>;
    try {
      pending = Promise.resolve(importer());
    } catch {
      answer("failed");
      return;
    }
    pending.then(
      (module) => {
        const right = verdict(module);
        if (!answered) answer(right ? "ready" : "broken");
        else if (right) options.onLate?.();
      },
      (error) => answer(error instanceof TypeError ? "failed" : "broken"),
    );
  });
  // A part that already answered (the importer threw at once) is not a running import.
  if (!answered) inFlight.set(importer, result);
  return result;
}
