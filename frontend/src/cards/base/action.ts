// One way to run an action, for every card (contract 1.3, section 2). It goes through
// `source.call`, so through the shared rules in `home/deliberate.ts`. The result is only how the
// call went: it never carries a state. A card never draws the state it expects (threat T14); it
// waits for Home Assistant to report it.
import type { ActionRequest, HomeSource } from "../../home/types.ts";

/** After this time without an answer a call counts as unknown. */
export const ACTION_ANSWER_MS = 10_000;

/**
 * - `done`: the source resolved, Home Assistant accepted the call.
 * - `failed`: the call was refused or never sent. The thing did not change because of this tap.
 * - `unknown`: the call was sent and no answer came. It may have been carried out: a card says
 *   that it does not know, never that it failed.
 */
export type ActionOutcome = "done" | "failed" | "unknown";

/** Codes that a source uses for a call that was sent and whose result is not known. */
const UNKNOWN_CODES: readonly unknown[] = ["no_answer", "aborted"];

/** Runs one call and says how it went. Never rejects, never throws. */
export function runCall(call: () => Promise<void>, limitMs: number): Promise<ActionOutcome> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve("unknown"), limitMs);
    const end = (outcome: ActionOutcome) => {
      clearTimeout(timer);
      resolve(outcome);
    };
    const refused = (error: unknown) => {
      const code = (error as { code?: unknown } | null | undefined)?.code;
      end(UNKNOWN_CODES.includes(code) ? "unknown" : "failed");
    };
    try {
      Promise.resolve(call()).then(() => end("done"), refused);
    } catch (error) {
      refused(error);
    }
  });
}

/** One action through `source.call`. Never rejects. No source: `failed`, nothing is sent. */
export function runAction(
  source: Pick<HomeSource, "call"> | null | undefined,
  action: ActionRequest,
  limitMs: number = ACTION_ANSWER_MS,
): Promise<ActionOutcome> {
  if (source === null || source === undefined) return Promise.resolve("failed");
  return runCall(() => source.call(action), limitMs);
}
