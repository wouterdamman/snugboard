// How a card starts an action: at once, or through the dialog of the deliberate step. Apart from action.ts,
// because the first load has no card that needs it: a room tile only switches lamps (cards/lamps.ts).
import { loadPart } from "../../app/load-part.ts";
import { hasDataRules, listedIn, needsConfirmation, stopsAtOnce } from "../../home/deliberate.ts";
import type {
  ActionRequest,
  Entity,
  Freshness,
  HomeSnapshot,
  HomeSource,
} from "../../home/types.ts";
import { type ActionOutcome, runAction } from "./action.ts";
import type { DeliberateDialog, DeliberateOrigin, DeliberateResult } from "./deliberate-dialog.ts";

// The rules for data come with the dialog (home/action-data.ts): the panel fetches that after every page. A
// constant, because `loadPart` shares one import between two calls with the same function.
const importRules = () => import("../../app/dialog.ts");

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
  // Without its rules the source refuses every call with data, so an early press waits for them. When the file
  // does not come the source says no, and the card says that it did not work.
  if (action.data !== undefined && !hasDataRules()) await loadPart(importRules, hasDataRules);
  return atOnce ? stopNow(source, action, entity) : runAction(source, action);
}
