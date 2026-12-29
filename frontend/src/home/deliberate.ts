import { HomeSourceError } from "./errors.ts";
import type { ActionData, ActionRequest, DeliberateIntent, Entity, Freshness } from "./types.ts";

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

/** Domains whose members are listed in the attribute `entity_id`. */
const GROUP_DOMAINS = ["group", "scene"];

/**
 * For a member that is not in the snapshot we only know the id, so the domains
 * whose class or members we cannot see count too: a cover may be a garage
 * door, a group or a scene may hold a lock.
 */
const UNKNOWN_MEANS_DELIBERATE = [...ALWAYS_DELIBERATE, "cover", ...GROUP_DOMAINS];

/** The domain of an id, in the form Home Assistant uses: no spaces, lower case. */
export function domainOf(id: string): string {
  return (id.trim().toLowerCase().split(".")[0] ?? "").trim();
}

function normalizedId(id: string): string {
  return id.trim().toLowerCase();
}

/**
 * True when the action needs a deliberate step. Every service of: a lock, an
 * alarm panel, a valve, a siren, a cover that is not visibly harmless (see
 * HARMLESS_COVER_CLASSES), and an entity whose `entity_id` attribute lists such
 * a member, at any depth. A group or scene whose member list is not visible
 * (no state, unavailable) counts too, and so does any entity whose `entity_id`
 * attribute is not a list of texts. A history or info tap never makes such a
 * call.
 *
 * The check fails closed. A member that is not in the snapshot is judged by
 * its id (UNKNOWN_MEANS_DELIBERATE); ids are compared without capitals and
 * spaces. A tree of more than DELIBERATE_MAX_VISITED entities counts as "needs
 * it". Only a cycle, or a member that is visibly harmless, ends in false.
 *
 * Known limit: a `switch`, `button`, `script` or `input_boolean` that opens
 * something looks harmless. Nothing in the data tells us.
 *
 * One rule, shared by every source and by the cards, so they cannot disagree.
 */
export function requiresDeliberateAction(
  entity: Entity,
  lookup: (id: string) => Entity | undefined,
): boolean {
  const visited = new Set<string>();
  const stack: Entity[] = [entity];
  while (stack.length > 0) {
    const current = stack.pop() as Entity;
    const key = normalizedId(current.id);
    if (visited.has(key)) continue;
    if (visited.size >= DELIBERATE_MAX_VISITED) return true;
    visited.add(key);
    const domain = domainOf(current.id) || current.domain.trim().toLowerCase();
    if (ALWAYS_DELIBERATE.includes(domain)) return true;
    const attributes = current.state?.attributes;
    if (domain === "cover") {
      const deviceClass = attributes?.get("device_class");
      if (typeof deviceClass !== "string") return true;
      if (!HARMLESS_COVER_CLASSES.includes(deviceClass.trim().toLowerCase())) return true;
    }
    const members = attributes?.get("entity_id");
    if (members === undefined) {
      // A group or scene without a visible member list may hold anything.
      if (GROUP_DOMAINS.includes(domain)) return true;
      continue;
    }
    // A member list of a shape we do not know (one text, a list in a list) may hold anything too.
    if (!Array.isArray(members)) return true;
    for (const id of members) {
      if (typeof id !== "string") return true;
      if (visited.has(normalizedId(id))) continue;
      const member = lookup(id) ?? lookup(normalizedId(id));
      if (member !== undefined) stack.push(member);
      else if (UNKNOWN_MEANS_DELIBERATE.includes(domainOf(id))) return true;
    }
  }
  return false;
}

/**
 * The only keys that service data may have. Everything else is refused, because
 * Home Assistant adds the target of a call to the service data
 * (`service_data.update(target)`, core.py in 2026.12.3): `area_id`, `device_id`,
 * `floor_id` and `label_id` would add more targets, and a blind with `area_id`
 * in its data could open a garage door in that area without the deliberate step.
 *
 * Only our own cards build service data. A card that needs another key adds it
 * here, with a look at what Home Assistant does with it. Never add a key that
 * names a target.
 */
export const ALLOWED_DATA_KEYS = [
  "brightness",
  "brightness_pct",
  "code",
  "color_temp_kelvin",
  "position",
  "temperature",
  "tilt_position",
  "transition",
] as const;

type DataKey = (typeof ALLOWED_DATA_KEYS)[number];

/** The longest code of a lock or an alarm panel that is sent. */
const MAX_CODE_LENGTH = 64;

function between(min: number, max: number): (value: unknown) => boolean {
  // NaN fails both comparisons, and the limits keep Infinity out.
  return (value) => typeof value === "number" && value >= min && value <= max;
}

/** What each key may hold. A key without a rule here does not compile. */
const DATA_VALUES: Readonly<Record<DataKey, (value: unknown) => boolean>> = {
  brightness: between(0, 255),
  brightness_pct: between(0, 100),
  code: (value) => typeof value === "string" && value.length > 0 && value.length <= MAX_CODE_LENGTH,
  color_temp_kelvin: between(1000, 20_000),
  position: between(0, 100),
  temperature: between(-100, 400),
  tilt_position: between(0, 100),
  transition: between(0, 300),
};

/**
 * What is wrong with service data, or null. It must be a plain object: a list, a Map or an object
 * with a prototype of its own can carry a target that `Object.keys` does not show. It never
 * repeats a value, because a value can be the code of a lock.
 */
export function dataProblem(data: unknown): string | null {
  if (data === undefined) return null;
  if (typeof data !== "object" || data === null || Array.isArray(data)) return "is not an object";
  const prototype: unknown = Object.getPrototypeOf(data);
  if (prototype !== Object.prototype && prototype !== null) return "is not a plain object";
  for (const key of Reflect.ownKeys(data)) {
    if (typeof key !== "string") return "has a key that is not a text";
    if (!(ALLOWED_DATA_KEYS as readonly string[]).includes(key)) {
      return `has a key that is not allowed: ${key.slice(0, 64)}`;
    }
    const property = Object.getOwnPropertyDescriptor(data, key);
    // A getter could give another value when the call is sent.
    if (property === undefined || !("value" in property) || !property.enumerable) {
      return `has a value that is not plain: ${key}`;
    }
    if (!DATA_VALUES[key as DataKey](property.value))
      return `has a value that is not valid: ${key}`;
  }
  return null;
}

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
  const problem = dataProblem(action.data);
  if (problem !== null) throw new HomeSourceError("invalid", `action data ${problem}`);
  if (isUnsupportedActionDomain(action.entityId)) {
    throw new HomeSourceError("invalid", "the group domain has no actions, act on the members");
  }
}

/** The same data gives the same text, whatever the order of the keys. */
function dataKey(data: ActionData | undefined): string {
  if (data === undefined) return "{}";
  const keys = Object.keys(data).sort();
  return JSON.stringify(keys.map((key) => [key, data[key]]));
}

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
}

/**
 * The whole check for an action, in one place: every source calls it after the
 * connection and the entity are checked. Does nothing for an action that needs
 * no deliberate step. Otherwise it refuses, in this order:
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
  if (!requiresDeliberateAction(entity, lookup)) return;
  if (context.freshness !== "live") {
    throw new HomeSourceError("not_connected", "this action needs live data, and the data is old");
  }
  if (action.service.trim().toLowerCase() === "toggle") {
    throw new HomeSourceError(
      "invalid",
      "toggle is not allowed here, say open or close, lock or unlock",
    );
  }
  const intent = action.deliberate;
  const refuse = (why: string) => new HomeSourceError("deliberate_required", why);
  if (intent === undefined) throw refuse("this action needs a deliberate step");
  if (
    typeof intent.id !== "string" ||
    intent.id === "" ||
    intent.entityId !== action.entityId ||
    intent.service !== action.service ||
    dataKey(intent.data) !== dataKey(action.data)
  ) {
    throw refuse("the confirmation is for another action");
  }
  const at = intent.confirmedAt;
  const age = context.now - at;
  if (typeof at !== "number" || !Number.isFinite(at) || age < 0 || age > DELIBERATE_MAX_AGE_MS) {
    throw refuse("the confirmation is too old or not valid");
  }
  // floor-ok: use is the method of our own ledger
  if (!context.ledger.use(intent.id, at, context.now)) {
    throw refuse("the confirmation was used already");
  }
}
