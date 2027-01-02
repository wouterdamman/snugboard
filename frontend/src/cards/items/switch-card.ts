// The switch card (1.4), and the example of every other card: it says only `face` and `controls`.
// The base does loading, no connection, old data, silence, messages and the deliberate step. The
// button says what it does ("Turn off"), and never draws the state that is expected after a tap:
// the card changes when Home Assistant reports it.
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import { icon } from "../../icons/icons.ts";
import { type Face, ItemCard, type Toggle } from "../base/item-card.ts";

export class SwitchCard extends ItemCard {
  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.common;
    return meaning(item) === "on"
      ? { icon: "bolt", word: t.on, tone: "active" }
      : { icon: "bolt", word: t.off, tone: "idle" };
  }

  protected override sign(item: Item) {
    return this.signOr(item, () => icon("bolt"));
  }

  protected override toggle(item: Item): Toggle {
    const t = messagesFor(this.language).cards.common;
    const on = meaning(item) === "on";
    return {
      on,
      text: on ? t.on : t.off,
      press: (event) => this.act(event, on ? "turn_off" : "turn_on"),
    };
  }
}

if (!customElements.get("snugboard-switch-card")) {
  customElements.define("snugboard-switch-card", SwitchCard);
}
