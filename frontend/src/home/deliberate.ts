import { HomeSourceError } from "./errors.ts";
import type {
  ActionData,
  ActionRequest,
  Entity,
  Freshness,
  HomeSettings,
  Safety,
} from "./types.ts";

/** A `DeliberateIntent` older than this is refused. */
export const DELIBERATE_MAX_AGE_MS = 15_000;

/** The most entities one check looks at. A bigger tree counts as "needs it". */
export const DELIBERATE_MAX_VISITED = 1000;

/** Domains where every service needs the deliberate step. */
const ALWAYS_DELIBERATE = ["lock", "alarm_control_panel", "valve", "siren"];

/**
 * Cover device classes that are not an entry point. Every other cover needs the
 * deliberate step: door, garage, gate and window, and also a cover without a
 * class, without a state, or with a class we do not know.
 *
 * `shutter` is in this list: Wouter decided on 2026-12-28 that roller shutters move
 * without a confirmation. A cover without a class still asks.
 */
export const HARMLESS_COVER_CLASSES = ["awning", "blind", "curtain", "damper", "shade", "shutter"];

/**
 * These can do anything, such as opening a door, and nothing in Home Assistant says so. They ask first
 * until an administrator says for that one thing that it need not (decision 0047).
 */
const CAN_DO_ANYTHING = ["scene", "script", "button", "input_button", "automation"];

/**
 * For a member that is not in the snapshot we only know the id, so the domains
 * whose class or members we cannot see count too: a cover may be a garage
 * door, a group or a scene may hold a lock.
 */
const UNKNOWN_MEANS_DELIBERATE = [...ALWAYS_DELIBERATE, "cover", "group", ...CAN_DO_ANYTHING];

/** The domain of an id, in the form Home Assistant uses: no spaces, lower case. */
export function domainOf(id: string): string {
  return (normalizedId(id).split(".")[0] ?? "").trim();
}

function normalizedId(id: string): string {
  return id.trim().toLowerCase();
}

/** What an administrator said about asking first. Null: not known yet. Undefined: there are no settings. */
export type Listed = Pick<Safety, "deliberate" | "notAsked"> | null | undefined;

export const listedIn = (settings: HomeSettings | undefined): Listed => settings?.safety;

/**
 * True when the action needs a deliberate step. Every service of: a lock, an
 * alarm panel, a valve, a siren, a cover that is not visibly harmless (see
 * HARMLESS_COVER_CLASSES), and an entity whose `entity_id` attribute lists such
 * a member, at any depth. A group whose member list is not visible
 * (no state, unavailable) counts too, and so does any entity whose `entity_id`
 * attribute is not a list of texts. A history or info tap never makes such a
 * call.
 *
 * The check fails closed. A member that is not in the snapshot is judged by
 * its id (UNKNOWN_MEANS_DELIBERATE); ids are compared without capitals and
 * spaces. A tree of more than DELIBERATE_MAX_VISITED entities counts as "needs
 * it". Only a cycle, or a member that is visibly harmless, ends in false.
 *
 * A `switch` or `input_boolean` that opens something looks harmless: nothing in the data tells us.
 * `listed.deliberate` has the ones that an administrator named (contract 2.5b), also as a member of a
 * group. `listed.notAsked` takes away only the rule of CAN_DO_ANYTHING, for that one thing (contract 3.3a):
 * a scene that lists a lock still asks. Null: nothing is known, and then everything needs the step.
 *
 * One rule, shared by every source and by the cards, so they cannot disagree.
 */
export function requiresDeliberateAction(
  entity: Entity,
  lookup: (id: string) => Entity | undefined,
  listed?: Listed,
): boolean {
  if (listed === null) return true;
  const visited = new Set<string>();
  const stack: Entity[] = [entity];
  while (stack.length > 0) {
    const current = stack.pop() as Entity;
    const key = normalizedId(current.id);
    if (visited.has(key)) continue;
    if (visited.size >= DELIBERATE_MAX_VISITED) return true;
    visited.add(key);
    if (listed?.deliberate.has(key)) return true;
    const domain = domainOf(current.id) || normalizedId(current.domain);
    if (ALWAYS_DELIBERATE.includes(domain)) return true;
    if (CAN_DO_ANYTHING.includes(domain) && !listed?.notAsked.has(key)) return true;
    const attributes = current.state?.attributes;
    if (domain === "cover") {
      const deviceClass = attributes?.get("device_class");
      if (typeof deviceClass !== "string") return true;
      if (!HARMLESS_COVER_CLASSES.includes(normalizedId(deviceClass))) return true;
    }
    const members = attributes?.get("entity_id");
    if (members === undefined) {
      // A group without a visible member list may hold anything.
      if (domain === "group") return true;
      continue;
    }
    // A member list of a shape we do not know (one text, a list in a list) may hold anything too.
    if (!Array.isArray(members)) return true;
    for (const id of members) {
      if (typeof id !== "string") return true;
      if (visited.has(normalizedId(id))) continue;
      const member = lookup(id) ?? lookup(normalizedId(id));
      if (member !== undefined) stack.push(member);
      else if (
        UNKNOWN_MEANS_DELIBERATE.includes(domainOf(id)) ||
        listed?.deliberate.has(normalizedId(id))
      )
        return true;
    }
  }
  return false;
}

/** The covers whose movement stops with one tap. A door or a window that is a cover still asks. */
const STOP_AT_ONCE_CLASSES: readonly unknown[] = ["garage", "gate"];
/** The states in which a cover moves. Exactly as Home Assistant writes them. */
const MOVING: readonly string[] = ["opening", "closing"];
/** `CoverEntityFeature.STOP` (core, components/cover/__init__.py). */
const COVER_STOP = 8;

/**
 * The one exception to the rule above: stopping a garage door or a gate that moves needs no
 * confirmation. Wouter decided so on 2026-12-29 (decision 0016), because a second counts there.
 * Everything must hold, and whatever is missing or unclear means that the old rule stays:
 * - the service is exactly `stop_cover`, without data;
 * - the entity is one cover, not a group: it lists no members;
 * - its class is `garage` or `gate`;
 * - the device says that it can stop;
 * - its state is `opening` or `closing`, on live data. Some openers work with one button, so a
 *   stop on a door that stands still could make it move.
 *
 * Known limit: we believe the state. A device that keeps saying `opening` after it stopped would
 * get the stop without a question.
 */
export function stopsAtOnce(
  action: Pick<ActionRequest, "entityId" | "service" | "data">,
  entity: Entity,
  freshness: Freshness,
): boolean {
  if (freshness !== "live") return false;
  if (action.service !== "stop_cover" || action.data !== undefined) return false;
  if (action.entityId !== entity.id || !entity.id.startsWith("cover.")) return false;
  const state = entity.state;
  if (state === null || state.availability !== "available" || !MOVING.includes(state.value)) {
    return false;
  }
  if (state.attributes.has("entity_id")) return false;
  if (!STOP_AT_ONCE_CLASSES.includes(state.attributes.get("device_class"))) return false;
  const features = state.attributes.get("supported_features");
  return Number.isInteger(features) && ((features as number) & COVER_STOP) === COVER_STOP;
}

/** What a card and a source ask about one action: the rule for the entity, and its one exception. */
export function needsConfirmation(
  action: Pick<ActionRequest, "entityId" | "service" | "data">,
  entity: Entity,
  lookup: (id: string) => Entity | undefined,
  freshness: Freshness,
  listed?: Listed,
): boolean {
  // A speaker that joins another one (contract 3.3c) is operated too. Its id is checked by the source.
  // The text of a list of one id is that id, and a source refuses any other list before this.
  const joins = lookup(String(Object(action.data).group_members));
  return (
    [entity, joins].some((one) => one && requiresDeliberateAction(one, lookup, listed)) &&
    !stopsAtOnce(action, entity, freshness)
  );
}

/**
 * The rules for service data (threat T03b) are in home/action-data.ts, which comes after the page is drawn, or
 * with the first action that needs it (cards/base/start-action.ts): the first load only switches lamps. Until it is there every call with data is refused.
 */
type Shape = (data: unknown, entityId: string, service: string) => string | null;
type Fit = (
  data: ActionData,
  entity: Entity,
  lookup: (id: string) => Entity | undefined,
) => string | null;
let shape: Shape | undefined;
let fit: Fit | undefined;
/** What is wrong with the keys and the kind of the values. */
export const setDataRules = (its: Shape | undefined): void => {
  shape = its;
};
export const hasDataRules = (): boolean => shape !== undefined;
/** What is wrong with the values for this entity as it is now (home/control-data.ts). */
export const hasFit = (): boolean => fit !== undefined;
export const setFit = (its: Fit): void => {
  fit = its;
};

/**
 * The old `group` domain has the services reload, set and remove, and no
 * turn_on or toggle (core, components/group/services.yaml). Cards act on the
 * members, never on a `group.` entity.
 */
export function isUnsupportedActionDomain(entityId: string): boolean {
  return domainOf(entityId) === "group";
}

/**
 * Every source calls this first, before it looks at the connection or sends
 * anything. Throws a `HomeSourceError` with code "invalid".
 */
export function assertActionShape(action: ActionRequest): void {
  const { data, entityId, service } = action;
  const problem =
    data === undefined ? null : shape ? shape(data, entityId, service) : "has no rules yet";
  if (problem !== null) throw new HomeSourceError("invalid", `action data ${problem}`);
  if (isUnsupportedActionDomain(entityId)) {
    throw new HomeSourceError("invalid", "a group");
  }
}

/** The same data gives the same text, whatever the order of the keys. */
function dataKey(data: ActionData | undefined): string {
  if (data === undefined) return "{}";
  const keys = Object.keys(data).sort();
  return JSON.stringify(keys.map((key) => [key, data[key]]));
}

/** Remembers which confirmations were used. One per source. */
export interface IntentLedger {
  /** True the first time an id is used, false after. */
  use(id: string, confirmedAt: number, now: number): boolean;
}

export function createIntentLedger(): IntentLedger {
  const used = new Map<string, number>();
  return {
    use(id, confirmedAt, now) {
      // A confirmation older than the limit is refused anyway, so forget it.
      for (const [key, at] of used) {
        if (now - at > DELIBERATE_MAX_AGE_MS) used.delete(key);
      }
      if (used.has(id)) return false;
      used.set(id, confirmedAt);
      return true;
    },
  };
}

export interface DeliberateContext {
  readonly now: number;
  /** The freshness of the data the call is made on. */
  readonly freshness: Freshness;
  readonly ledger: IntentLedger;
  readonly listed?: Listed;
}

/**
 * The whole check for an action, in one place: every source calls it after the
 * connection and the entity are checked. First the data must fit the entity as it is now. Then it does
 * nothing for an action that needs no deliberate step, nor for a stop that may go at once (`stopsAtOnce`). Otherwise it refuses, in
 * this order:
 * - data that is not live (a deliberate call is never made on old data),
 * - `toggle` (a person confirms "close", and it must not open),
 * - no intent, or an intent for another entity, service or data,
 * - a time that is not a finite number, in the future, or older than 15 seconds,
 * - an intent that was used before.
 * An intent is used up by the call that passes.
 */
export function assertDeliberate(
  action: ActionRequest,
  entity: Entity,
  lookup: (id: string) => Entity | undefined,
  context: DeliberateContext,
): void {
  const problem = action.data && fit?.(action.data, entity, lookup);
  if (problem) throw new HomeSourceError("invalid", `action data ${problem}`);
  if (!needsConfirmation(action, entity, lookup, context.freshness, context.listed)) return;
  if (context.freshness !== "live") {
    throw new HomeSourceError("not_connected", "old data");
  }
  if (normalizedId(action.service) === "toggle") {
    throw new HomeSourceError("invalid", "toggle");
  }
  const intent = action.deliberate;
  const refuse = (why: string) => new HomeSourceError("deliberate_required", `confirmation ${why}`);
  if (intent === undefined) throw refuse("missing");
  if (
    typeof intent.id !== "string" ||
    intent.id === "" ||
    intent.entityId !== action.entityId ||
    intent.service !== action.service ||
    dataKey(intent.data) !== dataKey(action.data)
  ) {
    throw refuse("other");
  }
  const at = intent.confirmedAt;
  const age = context.now - at;
  if (typeof at !== "number" || !Number.isFinite(at) || age < 0 || age > DELIBERATE_MAX_AGE_MS) {
    throw refuse("too old");
  }
  // floor-ok: use is the method of our own ledger
  if (!context.ledger.use(intent.id, at, context.now)) {
    throw refuse("used");
  }
}
