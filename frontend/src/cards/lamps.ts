// Switches the lights of one room. One light that fails never stops the others, a few calls run at
// the same time, and the result says how many did not switch. Every light goes through
// `source.call` on its own, so the deliberate rule judges every light on its own.
import type { ActionRequest } from "../home/types.ts";

/** Calls that may run at the same time. More would flood a slow home, one by one takes too long. */
export const LAMP_PARALLEL = 5;

/**
 * A call without an answer counts as failed after this time. Without a limit one lost answer would
 * keep the lamp button busy for ever.
 */
export const LAMP_ANSWER_MS = 10_000;

export interface LampResult {
  readonly total: number;
  readonly failed: number;
}

function withinTime(call: Promise<void>, limitMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no answer in time")), limitMs);
    call.then(resolve, reject).then(() => clearTimeout(timer));
  });
}

/**
 * Never rejects. `mayContinue` is asked before every call: when the data turns old halfway, the
 * lights that are left get no call and count as failed.
 */
export async function switchLights(
  ids: readonly string[],
  service: "turn_on" | "turn_off",
  call: (action: ActionRequest) => Promise<void>,
  mayContinue: () => boolean = () => true,
  limitMs: number = LAMP_ANSWER_MS,
): Promise<LampResult> {
  let next = 0;
  let failed = 0;
  const worker = async (): Promise<void> => {
    while (next < ids.length) {
      const entityId = ids[next] as string;
      next += 1;
      try {
        if (!mayContinue()) throw new Error("the data is old");
        await withinTime(call({ entityId, service }), limitMs);
      } catch {
        failed += 1;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(LAMP_PARALLEL, ids.length) }, worker));
  return { total: ids.length, failed };
}
