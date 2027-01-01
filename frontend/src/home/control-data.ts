// The data of a number and a choice (contract 3.3a, section 5), which comes with the card that sends it
// (cards/items/control-card.ts). Until then a source refuses `set_value` and `select_option`. The value must
// fit the entity as it is now: the card looks before it offers something, and the source before it sends.
import { domainOf, setFit } from "./deliberate.ts";
import type { ActionData, Entity } from "./types.ts";

/** Home Assistant has no longer state than this, so a longer option can never be the state. */
const MAX_OPTION_LENGTH = 255;
/** So many options of one thing are offered. */
export const MAX_OPTIONS = 200;

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const isOption = (value: unknown): value is string =>
  typeof value === "string" && value.length <= MAX_OPTION_LENGTH;

/** From where to where a number can go, or null when the entity does not say it in a way that makes sense. */
export function rangeOf(entity: Entity): { readonly min: number; readonly max: number } | null {
  const [min, max] = ["min", "max"].map((key) => entity.state?.attributes.get(key));
  return finite(min) && finite(max) && min < max ? { min, max } : null;
}

/** What can be chosen, exactly as the entity lists it, each once. */
export function optionsOf(entity: Entity): readonly string[] {
  const list = entity.state?.attributes.get("options");
  return Array.isArray(list)
    ? Array.from(new Set(list.filter(isOption))).slice(0, MAX_OPTIONS)
    : [];
}

const NUMBERS: readonly string[] = ["number", "input_number"];
const CHOICES: readonly string[] = ["select", "input_select"];

/** A key, a source or an app of a TV (contract 3.3b, section 3), or a speaker that joins (contract 3.3c, section 7). */
export const isForTv = (data: ActionData): boolean =>
  (data.command ?? data.button ?? data.source ?? data.activity ?? data.group_members) !== undefined;

/** What is wrong with the value for this entity as it is now, or null. */
export function valueProblem(data: ActionData, entity: Entity): string | null {
  const domain = domainOf(entity.id);
  // Only with the lists of the keys (home/remote-check.ts), which take this over.
  if (isForTv(data)) return "needs the lists of the keys of a TV";
  if (NUMBERS.includes(domain)) {
    const range = rangeOf(entity);
    const value = data.value as number;
    return range !== null && value >= range.min && value <= range.max ? null : "is out of range";
  }
  return CHOICES.includes(domain) && !optionsOf(entity).includes(data.option as string)
    ? "is not one of the options"
    : null;
}

setFit(valueProblem);
