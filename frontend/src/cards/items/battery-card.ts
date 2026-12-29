// The battery card (1.5), display only. A battery sensor reports a percentage; a binary battery
// sensor is on when the battery is low (inverted, see data/meaning.ts). "Low" is at 20 % or less
// (placeholder, one constant). A battery that does not report, or reports a number outside 0 to
// 100, says "Not reporting" and is never drawn as full or as fine.
import { domainKey } from "../../data/kinds.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { parseDecimal } from "../../home/text.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type Face, ItemCard } from "../base/item-card.ts";

/** At this percentage or less a battery is low (placeholder: Wouter decides). */
export const LOW_PERCENT = 20;

/** The whole percentage of a battery sensor, as shown and as judged, or null when it is not 0 to 100. */
export function percentOf(item: Item): number | null {
  const value = parseDecimal(item.entity.state?.value);
  return value !== null && value >= 0 && value <= 100 ? Math.round(value) : null;
}

export class BatteryCard extends ItemCard {
  protected override isSilent(item: Item): boolean {
    if (super.isSilent(item)) return true;
    return domainKey(item.entity) === "sensor" && percentOf(item) === null;
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards;
    const state = meaning(item);
    const percent = percentOf(item);
    const low =
      state === "low" || (state === "value" && percent !== null && percent <= LOW_PERCENT);
    const detail =
      percent === null ? undefined : t.common.percent(formatNumber(this.language, percent));
    const word = low ? t.battery.low : t.battery.notLow;
    return {
      icon: low ? "battery-low" : "battery",
      word,
      tone: low ? "attention" : "idle",
      ...(detail === undefined ? {} : { detail, known: `${word}, ${detail}` }),
    };
  }
}

if (!customElements.get("snugboard-battery-card")) {
  customElements.define("snugboard-battery-card", BatteryCard);
}
