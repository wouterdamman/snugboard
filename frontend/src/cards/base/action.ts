// One way to run an action, for every card (contract 1.3, section 2). It goes through
// `source.call`, so through the shared rules in `home/deliberate.ts`. The result is only how the
// call went: it never carries a state. A card never draws the state it expects (threat T14); it
// waits for Home Assistant to report it.
import { listedIn, needsConfirmation, stopsAtOnce } from "../../home/deliberate.ts";
import type {
  ActionRequest,
  Entity,
  Freshness,
  HomeSnapshot,
  HomeSource,
} from "../../home/types.ts";
import type { DeliberateDialog, DeliberateOrigin, DeliberateResult } from "./deliberate-dialog.ts";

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

export interface ActionContext {
  readonly source: HomeSource | null | undefined;
  readonly home: HomeSnapshot | null | undefined;
  /** The one dialog of the panel. Without it nothing that needs a deliberate step can start. */
  readonly dialog: Pick<DeliberateDialog, "open"> | null | undefined;
}

/**
 * How fresh the data is that a card acts on: `live` only when the snapshot and the source both say
 * so. The snapshot can lag after a sleep, and a source that throws knows nothing.
 */
function freshnessNow(source: HomeSource, home: HomeSnapshot): Freshness {
  if (home.freshness !== "live" || home.connection !== "connected") return "stale";
  try {
    return source.freshness();
  } catch {
    return "stale";
  }
}

/**
 * The movements that were stopped with one tap, per source: the entity and the time its state
 * changed. Home Assistant can say `opening` for a moment after the stop, and an opener with one
 * button could start again at a second stop. So a second stop of the same movement asks first.
 */
const stopped = new WeakMap<HomeSource, Map<string, number>>();

function alreadyStopped(source: HomeSource, entity: Entity): boolean {
  const at = stopped.get(source)?.get(entity.id);
  return at !== undefined && at === entity.state?.lastChanged;
}

async function stopNow(
  source: HomeSource,
  action: ActionRequest,
  entity: Entity,
): Promise<ActionOutcome> {
  const movements = stopped.get(source) ?? new Map<string, number>();
  stopped.set(source, movements);
  movements.set(entity.id, entity.state?.lastChanged ?? 0);
  const outcome = await runAction(source, action);
  // Nothing was carried out, so the next tap may try again at once.
  if (outcome === "failed") movements.delete(entity.id);
  return outcome;
}

/**
 * The one way a card starts an action. An entity that needs the deliberate step (the rule of
 * `needsConfirmation`) never gets a call from here: the dialog asks the person first and
 * is the only place that makes the confirmation. Every other entity gets `runAction`. A card
 * that skips this function is still refused by the source (`deliberate_required`).
 *
 * `origin` says where the person tapped, so that the confirm control never lies there. It is
 * required: without it, impatient taps at the same place can confirm.
 *
 * The answer of the dialog comes back as it is. `cancelled` (the person said no), `changed` (the
 * data changed while it was open) and `refused` (it did not open) all mean that nothing was sent.
 * `onSending` is called once at the moment a call is really sent: at once for an entity without the
 * deliberate step, and at the confirmation for one with it. Never while the dialog is open.
 * They stay apart because a card says nothing after a "no", but must say why after the others.
 */
export async function startAction(
  context: ActionContext,
  request: Omit<ActionRequest, "deliberate">,
  origin: DeliberateOrigin,
  onSending?: () => void,
): Promise<DeliberateResult> {
  const { source, home, dialog } = context;
  if (!source || !home) return "failed";
  // Each field is read once, before anything is decided: a getter must not be able to show the
  // rule one thing and hand the dialog or the source another. A card does not make
  // confirmations: whatever it passes as `deliberate` is never read.
  let action: ActionRequest;
  try {
    const { entityId, service: name, data } = request;
    action = { entityId, service: name, ...(data === undefined ? {} : { data }) };
  } catch {
    return "failed";
  }
  const entity = home.entities.get(action.entityId);
  if (entity === undefined) return "failed";
  const lookup = (id: string) => home.entities.get(id);
  const freshness = freshnessNow(source, home);
  const atOnce = stopsAtOnce(action, entity, freshness);
  if (
    needsConfirmation(action, entity, lookup, freshness, listedIn(home.settings)) ||
    (atOnce && alreadyStopped(source, entity))
  ) {
    if (!dialog) return "failed";
    return dialog.open(action, origin, onSending);
  }
  onSending?.();
  return atOnce ? stopNow(source, action, entity) : runAction(source, action);
}
