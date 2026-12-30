// Makes a confirmation. A file of its own, because only the confirmation dialog makes one; the check of
// it is in `deliberate.ts`, which is in the first load.
import type { ActionData, ActionRequest, DeliberateIntent } from "./types.ts";

let intentCounter = 0;

/** A frozen copy of flat service data, arrays included. */
function frozenCopy(data: ActionData): ActionData {
  const copy: Record<string, ActionData[string]> = {};
  for (const key of Object.keys(data)) {
    const value = data[key];
    copy[key] = Array.isArray(value) ? Object.freeze(value.slice()) : (value as ActionData[string]);
  }
  return Object.freeze(copy);
}

/** Made by the confirmation step of a card, once per confirmation. */
export function createDeliberateIntent(
  action: Pick<ActionRequest, "entityId" | "service" | "data">,
  now: number,
): DeliberateIntent {
  intentCounter += 1;
  return {
    id: `${now}-${intentCounter}`,
    entityId: action.entityId,
    service: action.service,
    // A copy, so that changing the data of the call afterwards cannot change what was confirmed.
    ...(action.data === undefined ? {} : { data: frozenCopy(action.data) }),
    confirmedAt: now,
  };
}
