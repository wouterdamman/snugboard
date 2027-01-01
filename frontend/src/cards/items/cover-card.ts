// The cover card (contract 1.4, section 3): blinds, shutters, curtains and the other harmless
// classes. Open, close and stop when the device has them, a position slider and tilt when it has
// those. Stop is there only while the cover moves. The state word follows Home Assistant, and the
// position is never turned around: 0 is what Home Assistant calls closed. A cover that is not a
// harmless class never gets this card (it is an entry, 1.5). Every call goes through `act`, so a
// cover that needs the confirmation gets it.
import { html, nothing, type TemplateResult } from "lit";
import { COVER_FEATURES, hasFeature, numberAttr } from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { icon } from "../../icons/icons.ts";
import { moveOf, renderButton, renderButtonRow } from "../base/controls.ts";
import { type Face, ItemCard } from "../base/item-card.ts";
import "../base/slider.ts";
import type { SliderCommit } from "../base/slider.ts";

const PERCENT = { min: 0, max: 100 } as const;

export class CoverCard extends ItemCard {
  /** The reported position in percent, or null. Never turned around. */
  private position(item: Item): number | null {
    return numberAttr(item, "current_position", PERCENT);
  }

  private tiltPosition(item: Item): number | null {
    return numberAttr(item, "current_tilt_position", PERCENT);
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards;
    const position = this.position(item);
    // The slider says the position already; without one the head does.
    const percent =
      position === null || hasFeature(item, COVER_FEATURES.setPosition)
        ? undefined
        : t.common.percent(formatNumber(this.language, position));
    switch (meaning(item)) {
      case "open": {
        const partly = position !== null && position >= 1 && position <= 99;
        return partly
          ? {
              icon: "blinds",
              word: t.cover.partlyOpen,
              tone: "active",
              ...(percent === undefined ? {} : { detail: percent }),
            }
          : { icon: "blinds", word: t.common.open, tone: "active" };
      }
      case "opening":
        return {
          icon: "blinds",
          word: t.common.opening,
          tone: "active",
          ...(percent === undefined ? {} : { detail: percent }),
        };
      case "closing":
        return {
          icon: "blinds",
          word: t.common.closing,
          tone: "active",
          ...(percent === undefined ? {} : { detail: percent }),
        };
      default:
        return { icon: "blinds-closed", word: t.common.closed, tone: "idle" };
    }
  }

  /** One line on Home: the state under the name, and the one thing to do next. */
  protected override sign(item: Item) {
    return icon(this.face(item).icon);
  }

  protected override under(item: Item, { word }: Face): string {
    const position = this.position(item);
    return position === null || position === 0 || position === 100
      ? word
      : `${word}, ${messagesFor(this.language).cards.common.percent(formatNumber(this.language, position))}`;
  }

  protected override operated(item: Item): TemplateResult | null {
    const move = moveOf(item);
    if (move === null) return null;
    const word = messagesFor(this.language).cards.cover[move];
    return renderButton({
      label: word,
      name: `${word}: ${item.name}`,
      disabled: !this.canAct(),
      onPress: (event) => this.act(event, `${move}_cover`),
    });
  }

  protected override controls(item: Item, usable: boolean): TemplateResult | typeof nothing {
    const t = messagesFor(this.language).cards;
    const state = meaning(item);
    const moving = state === "opening" || state === "closing";
    const buttons = [];
    if (hasFeature(item, COVER_FEATURES.open)) {
      buttons.push({
        label: t.cover.open,
        disabled: !usable,
        onPress: (event: Event) => this.act(event, "open_cover"),
      });
    }
    if (moving && hasFeature(item, COVER_FEATURES.stop)) {
      buttons.push({
        label: t.cover.stop,
        disabled: !usable,
        onPress: (event: Event) => this.act(event, "stop_cover"),
      });
    }
    if (hasFeature(item, COVER_FEATURES.close)) {
      buttons.push({
        label: t.cover.close,
        disabled: !usable,
        onPress: (event: Event) => this.act(event, "close_cover"),
      });
    }
    const tilt = [];
    if (hasFeature(item, COVER_FEATURES.openTilt)) {
      tilt.push({
        label: t.cover.openTilt,
        disabled: !usable,
        onPress: (event: Event) => this.act(event, "open_cover_tilt"),
      });
    }
    if (hasFeature(item, COVER_FEATURES.closeTilt)) {
      tilt.push({
        label: t.cover.closeTilt,
        disabled: !usable,
        onPress: (event: Event) => this.act(event, "close_cover_tilt"),
      });
    }
    const percent = (value: number) => t.common.percent(formatNumber(this.language, value));
    return html`${buttons.length === 0 ? nothing : renderButtonRow(buttons)}${
      hasFeature(item, COVER_FEATURES.setPosition)
        ? html`<snugboard-slider
            label=${t.cover.position}
            .min=${0}
            .max=${100}
            .step=${1}
            .value=${this.position(item)}
            .format=${percent}
            .language=${this.language}
            .disabled=${!usable}
            .busy=${this.busy}
            @slider-commit=${(event: CustomEvent<SliderCommit>) =>
              this.act(event, "set_cover_position", { position: Math.round(event.detail.value) })}
          ></snugboard-slider>`
        : nothing
    }${tilt.length === 0 ? nothing : renderButtonRow(tilt)}${
      hasFeature(item, COVER_FEATURES.setTiltPosition)
        ? html`<snugboard-slider
            label=${t.cover.tilt}
            .min=${0}
            .max=${100}
            .step=${1}
            .value=${this.tiltPosition(item)}
            .format=${percent}
            .language=${this.language}
            .disabled=${!usable}
            .busy=${this.busy}
            @slider-commit=${(event: CustomEvent<SliderCommit>) =>
              this.act(event, "set_cover_tilt_position", {
                tilt_position: Math.round(event.detail.value),
              })}
          ></snugboard-slider>`
        : nothing
    }`;
  }
}

if (!customElements.get("snugboard-cover-card")) {
  customElements.define("snugboard-cover-card", CoverCard);
}
