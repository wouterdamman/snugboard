// The reading card (contract 1.4, section 3): temperature and humidity. The number and its unit.
// The state must be a plain decimal within the limits of the kind; any other text, a number out of
// range, or an unexpected unit is "Not reporting", never a number that cannot be true. No control.
import { textAttr } from "../../data/features.ts";
import type { Item } from "../../data/types.ts";
import { parseDecimal } from "../../home/text.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type Face, ItemCard } from "../base/item-card.ts";
import { HUMIDITY_LIMITS, TEMPERATURE_LIMITS } from "../room-state.ts";

/** The most decimals that are shown: a sensor that sends 21.4999999 shows 21.5. */
const MAX_DIGITS = 1;

/** As many decimals as the sensor sends, at most MAX_DIGITS: "45" stays "45", "21.50" is "21.5". */
function digitsOf(state: string | undefined): number {
  const dot = state?.indexOf(".") ?? -1;
  return dot < 0 || state === undefined ? 0 : Math.min(MAX_DIGITS, state.length - dot - 1);
}

export class ReadingCard extends ItemCard {
  /** The number of the state, or null when it is not a plain decimal within the limits of the kind. */
  private value(item: Item): number | null {
    const limits = item.kind === "humidity" ? HUMIDITY_LIMITS : TEMPERATURE_LIMITS;
    const value = parseDecimal(item.entity.state?.value);
    return value !== null && value >= limits.min && value <= limits.max ? value : null;
  }

  protected override isSilent(item: Item): boolean {
    return super.isSilent(item) || this.value(item) === null;
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.reading;
    const value = this.value(item);
    const humidity = item.kind === "humidity";
    const unit = textAttr(item, "unit_of_measurement");
    const number =
      value === null ? "" : formatNumber(this.language, value, digitsOf(item.entity.state?.value));
    return {
      icon: humidity ? "humidity" : "temperature",
      word: humidity ? t.humidity : t.temperature,
      tone: "idle",
      detail: unit === null ? number : `${number}\u00a0${unit}`,
    };
  }
}

if (!customElements.get("snugboard-reading-card")) {
  customElements.define("snugboard-reading-card", ReadingCard);
}
