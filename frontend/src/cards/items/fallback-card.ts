// The fallback card (1.6, contract section 5): everything that no other card expects. It shows the
// icon of the kind, the name, our word for the kind, the state as cleaned text with its unit, and
// when it last changed (the base does that). It never has a control and says nothing about good or
// bad: `on` and `off` of a class that we do not know are shown as the text they are. A device that
// is unavailable, unknown or has no state says "Not reporting" (the base decides, from the report).
import type { Item } from "../../data/types.ts";
import { cleanName } from "../../home/text.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type Face, ItemCard } from "../base/item-card.ts";
import { KIND_ICONS } from "../base/kind-icons.ts";

/** At most this many characters of a state, and of a unit, are shown. Counted in whole characters. */
export const STATE_LIMIT = 40;
export const UNIT_LIMIT = 12;

/** The first `limit` characters of a text, never cutting inside a character. */
function clip(text: string, limit: number): string {
  const characters = Array.from(text);
  return characters.length <= limit ? text : `${characters.slice(0, limit).join("")}\u2026`;
}

/** The state of an item as the text it is, followed by its unit. Empty when there is nothing to say. */
export function stateText(item: Item): string {
  const state = item.entity.state;
  if (state === null) return "";
  const value = cleanName(state.value);
  if (value === null) return "";
  const unit = cleanName(state.attributes.get("unit_of_measurement"));
  const shown = clip(value, STATE_LIMIT);
  return unit === null ? shown : `${shown} ${clip(unit, UNIT_LIMIT)}`;
}

export class FallbackCard extends ItemCard {
  /** Any state that Home Assistant reports is readable text here, so only a missing report is silent. */
  protected override isSilent(item: Item): boolean {
    return item.report !== "live";
  }

  /** This card never has a history button: it does not know what its numbers or states mean. */
  protected override hasHistory(): boolean {
    return false;
  }

  protected override face(item: Item): Face {
    return {
      icon: KIND_ICONS[item.kind],
      word: messagesFor(this.language).kind[item.kind],
      tone: "idle",
      detail: stateText(item),
    };
  }
}

if (!customElements.get("snugboard-fallback-card")) {
  customElements.define("snugboard-fallback-card", FallbackCard);
}
