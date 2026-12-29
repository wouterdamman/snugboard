// The motion card (contract 1.4, section 3): motion, occupancy and presence sensors. Detected or
// clear, and when it last changed. Display only. A sensor that says nothing is "Not reporting",
// never "No motion".
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type Face, ItemCard } from "../base/item-card.ts";

export class MotionCard extends ItemCard {
  protected override isSilent(item: Item): boolean {
    if (super.isSilent(item)) return true;
    const state = meaning(item);
    return state !== "detected" && state !== "clear";
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.motion;
    return meaning(item) === "detected"
      ? { icon: "motion", word: t.detected, tone: "active" }
      : { icon: "motion", word: t.clear, tone: "idle" };
  }
}

if (!customElements.get("snugboard-motion-card")) {
  customElements.define("snugboard-motion-card", MotionCard);
}
