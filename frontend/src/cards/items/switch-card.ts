// The switch card (1.4), and the example of every other card: it says only `face` and `controls`.
// The base does loading, no connection, old data, silence, messages and the deliberate step. The
// button says what it does ("Turn off"), and never draws the state that is expected after a tap:
// the card changes when Home Assistant reports it.
import { html, type TemplateResult } from "lit";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import { renderButtonRow } from "../base/controls.ts";
import { type Face, ItemCard } from "../base/item-card.ts";

export class SwitchCard extends ItemCard {
  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.common;
    return meaning(item) === "on"
      ? { icon: "toggle-on", word: t.on, tone: "active" }
      : { icon: "toggle-off", word: t.off, tone: "idle" };
  }

  protected override controls(item: Item, usable: boolean): TemplateResult {
    const t = messagesFor(this.language).cards.common;
    const on = meaning(item) === "on";
    return html`${renderButtonRow([
      {
        label: on ? t.turnOff : t.turnOn,
        disabled: !usable,
        onPress: (event) => this.act(event, on ? "turn_off" : "turn_on"),
      },
    ])}`;
  }
}

if (!customElements.get("snugboard-switch-card")) {
  customElements.define("snugboard-switch-card", SwitchCard);
}
