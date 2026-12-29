// The stand-in for a card that is not built yet: the icon of the kind, our word for the kind, the
// name and the state as text. It has no control, says nothing about good or bad, and shows any state
// as the text it is. Every file in cards/items/ starts as a one-line subclass of this and is
// replaced by its sub-phase (1.4 to 1.6).
import type { Item } from "../../data/types.ts";
import { cleanName } from "../../home/text.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type Face, ItemCard } from "./item-card.ts";
import { KIND_ICONS } from "./kind-icons.ts";

/** At most this much of a state is shown. */
const STATE_LIMIT = 40;

export class StandInCard extends ItemCard {
  protected override isSilent(item: Item): boolean {
    return item.report !== "live";
  }

  protected override face(item: Item): Face {
    const state = cleanName(item.entity.state?.value)?.slice(0, STATE_LIMIT) ?? "";
    const unit = cleanName(item.entity.state?.attributes.get("unit_of_measurement")) ?? "";
    return {
      icon: KIND_ICONS[item.kind],
      word: messagesFor(this.language).kind[item.kind],
      tone: "idle",
      detail: unit === "" ? state : `${state} ${unit}`,
    };
  }
}
