// A number from the attributes of a state. Apart from features.ts, because the tile of a room needs
// only this, and the tables there would be in the first load with it. Hostile input.
import type { Item } from "./types.ts";

export function attributeOf(item: Item, key: string): unknown {
  return item.entity.state?.attributes.get(key);
}

export interface NumberLimits {
  readonly min: number;
  readonly max: number;
  /** Only whole numbers pass. */
  readonly whole?: boolean;
}

/** The number of an attribute, or null: not a number, not finite, outside the limits. */
export function numberAttr(item: Item, key: string, limits: NumberLimits): number | null {
  const value = attributeOf(item, key);
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < limits.min || value > limits.max) return null;
  if (limits.whole === true && !Number.isInteger(value)) return null;
  return value;
}
