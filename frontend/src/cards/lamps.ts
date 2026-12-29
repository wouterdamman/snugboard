// Switches the lights of one room. One light that fails never stops the others, a few calls run at
// the same time, and the result says how many did not switch and of how many we do not know. Every
// light goes through `source.call` on its own, so the deliberate rule judges every light on its own.
import type { ActionRequest } from "../home/types.ts";

/** Calls that may run at the same time. More would flood a slow home, one by one takes too long. */
export const LAMP_PARALLEL = 5;

/** After this time without an answer a call no longer holds up the next one. */
export const LAMP_ANSWER_MS = 10_000;

/** The whole action takes at most this long, however many lights the room has. */
export const LAMP_TOTAL_MS = 20_000;

/** How long the tile says what went wrong. After that the state of the room speaks for itself. */
export const LAMP_RESULT_MS = 20_000;

export interface LampLimits {
  readonly answerMs: number;
  readonly totalMs: number;
}

export interface LampResult {
  readonly total: number;
  /** The call was refused, or it was never sent. The light did not switch because of this tap. */
  readonly failed: number;
  /** The call was sent and no answer came. The light may have switched: never say it failed. */
  readonly unknown: number;
}

type Outcome = "done" | "failed" | "unknown";

/** Codes that a source uses for a call that was sent and whose result is not known. */
const UNKNOWN_CODES: readonly unknown[] = ["no_answer", "aborted"];

function outcomeOf(call: () => Promise<void>, limitMs: number): Promise<Outcome> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve("unknown"), limitMs);
    const end = (outcome: Outcome) => {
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

/**
 * Never rejects. `mayContinue` is asked before every call: when the data turns old halfway, or the
 * tile shows another room, the lights that are left get no call and count as failed. The same goes
 * for the lights that are left when the total time is over.
 */
export async function switchLights(
  ids: readonly string[],
  service: "turn_on" | "turn_off",
  call: (action: ActionRequest) => Promise<void>,
  mayContinue: () => boolean = () => true,
  limits: LampLimits = { answerMs: LAMP_ANSWER_MS, totalMs: LAMP_TOTAL_MS },
): Promise<LampResult> {
  const end = Date.now() + limits.totalMs;
  let next = 0;
  let failed = 0;
  let unknown = 0;
  const worker = async (): Promise<void> => {
    while (next < ids.length) {
      const entityId = ids[next] as string;
      next += 1;
      const left = end - Date.now();
      if (left <= 0 || !mayContinue()) {
        failed += 1;
        continue;
      }
      const outcome = await outcomeOf(
        () => call({ entityId, service }),
        Math.min(limits.answerMs, left),
      );
      if (outcome === "failed") failed += 1;
      if (outcome === "unknown") unknown += 1;
    }
  };
  await Promise.all(Array.from({ length: Math.min(LAMP_PARALLEL, ids.length) }, worker));
  return { total: ids.length, failed, unknown };
}
