// The contact card (contract 1.4, section 3): a door, a window, a garage door or a gate that is a
// binary sensor. It reports and never operates: no control. Open is the tone that asks for
// attention, because a room must not look fine while something is open. A sensor that says nothing
// is "Not reporting" with an attention tone (the base does that for a safety kind), never closed.
// A cover that is a door goes to the entry card (1.5).
import { html, nothing, type TemplateResult } from "lit";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import type { IconName } from "../../icons/icons.ts";
import { isOld, renderAge } from "../base/age.ts";
import { type Face, ItemCard } from "../base/item-card.ts";

export class ContactCard extends ItemCard {
  /** Only on and off of a class that has a meaning here. Any other state claims nothing. */
  protected override isSilent(item: Item): boolean {
    if (super.isSilent(item)) return true;
    const state = meaning(item);
    return state !== "open" && state !== "closed";
  }

  private glyph(item: Item, open: boolean): IconName {
    switch (item.kind) {
      case "window":
        return "window";
      case "garage_door":
        return "garage";
      case "gate":
        return "gate";
      default:
        return open ? "door-open" : "door-closed";
    }
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.common;
    const open = meaning(item) === "open";
    return open
      ? { icon: this.glyph(item, true), word: t.open, tone: "attention" }
      : { icon: this.glyph(item, false), word: t.closed, tone: "idle" };
  }

  /**
   * Not a control: the contract asks for "last changed" always, and the base shows it only after a
   * day for a safety kind. Until the base can say so, the card adds it while the base does not.
   */
  protected override controls(item: Item, _usable: boolean): TemplateResult | typeof nothing {
    if (isOld(item, this.now())) return nothing;
    const age = renderAge(item, this.now(), this.language, "always");
    return age === nothing ? nothing : html`<div class="meta">${age}</div>`;
  }
}

if (!customElements.get("snugboard-contact-card")) {
  customElements.define("snugboard-contact-card", ContactCard);
}
