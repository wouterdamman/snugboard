// The entry card (1.5, contract 1.4 to 1.7, section 4): a garage door, a gate, and a door or a
// window that is a cover. Open, close and stop, each through the deliberate dialog, and only what
// the device supports. No slider: a position is never sent from here. A binary sensor of these
// kinds is shown by the contact card, and if one ever reaches this card it gets no control.
// Stopping a garage door or a gate that moves goes at once: `stopsAtOnce` in home/deliberate.ts
// decides that, not this card (decision 0016).
import { html, nothing, type TemplateResult } from "lit";
import { COVER_FEATURES, hasFeature, numberAttr } from "../../data/features.ts";
import { domainKey } from "../../data/kinds.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type IconName, icon } from "../../icons/icons.ts";
import { type ButtonSpec, moveOf, renderButton, renderButtonRow } from "../base/controls.ts";
import { type Face, ItemCard } from "../base/item-card.ts";

const CLOSED_ICONS: Readonly<Record<string, IconName>> = {
  garage_door: "garage",
  gate: "gate",
  door: "door-closed",
  window: "window",
};
const OPEN_ICONS: Readonly<Record<string, IconName>> = {
  garage_door: "garage",
  gate: "gate",
  door: "door-open",
  window: "window",
};

/** How far a cover is open, from 1 to 99 only: 0 and 100 say nothing more than the state. */
function partly(item: Item): number | null {
  const position = numberAttr(item, "current_position", { min: 1, max: 99 });
  return position;
}

export class EntryCard extends ItemCard {
  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards;
    const state = meaning(item);
    const closed = CLOSED_ICONS[item.kind] ?? "door-closed";
    const open = OPEN_ICONS[item.kind] ?? "door-open";
    switch (state) {
      case "closed":
        return { icon: closed, word: t.common.closed, tone: "idle" };
      case "opening":
        return { icon: open, word: t.common.opening, tone: "active" };
      case "closing":
        return { icon: open, word: t.common.closing, tone: "active" };
      case "open": {
        const position = partly(item);
        return position === null
          ? { icon: open, word: t.common.open, tone: "active" }
          : {
              icon: open,
              word: t.cover.partlyOpen,
              tone: "active",
              detail: t.common.percent(String(position)),
            };
      }
      default:
        // Not a state of a cover: the base shows "Not reporting" before it gets here.
        return { icon: "silent", word: messagesFor(this.language).notice.silent, tone: "idle" };
    }
  }

  /** One line on Home: the state under the name, and the one thing to do next. */
  protected override sign(item: Item) {
    return domainKey(item.entity) === "cover" ? icon(this.face(item).icon) : null;
  }

  protected override under(_item: Item, { word, detail }: Face): string {
    return detail === undefined ? word : `${word}, ${detail}`;
  }

  protected override operated(item: Item): TemplateResult | null {
    const move = domainKey(item.entity) === "cover" ? moveOf(item) : null;
    if (move === null) return null;
    const word = messagesFor(this.language).cards.entry[move];
    return renderButton({
      label: word,
      name: `${word}: ${item.name}`,
      disabled: !this.canAct(),
      onPress: (event) => this.act(event, `${move}_cover`),
    });
  }

  protected override controls(item: Item, usable: boolean): TemplateResult | typeof nothing {
    // Only a cover is operated. A binary sensor never gets a control, whatever its kind.
    if (domainKey(item.entity) !== "cover") return nothing;
    const t = messagesFor(this.language).cards.entry;
    const state = meaning(item);
    const moving = state === "opening" || state === "closing";
    const fully = state === "open" && partly(item) === null;
    const specs: ButtonSpec[] = [];
    if (hasFeature(item, COVER_FEATURES.open) && !fully) {
      specs.push({
        label: t.open,
        disabled: !usable,
        onPress: (event) => this.act(event, "open_cover"),
      });
    }
    if (hasFeature(item, COVER_FEATURES.close) && state !== "closed") {
      specs.push({
        label: t.close,
        disabled: !usable,
        onPress: (event) => this.act(event, "close_cover"),
      });
    }
    // Stop is there while it moves, and only while it moves.
    if (moving && hasFeature(item, COVER_FEATURES.stop)) {
      specs.push({
        label: t.stop,
        disabled: !usable,
        onPress: (event) => this.act(event, "stop_cover"),
      });
    }
    return specs.length === 0 ? nothing : html`${renderButtonRow(specs)}`;
  }
}

if (!customElements.get("snugboard-entry-card")) {
  customElements.define("snugboard-entry-card", EntryCard);
}
