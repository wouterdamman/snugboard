// The fan card (1.5): on and off, speed and swing, each only when `supported_features` has it and
// Home Assistant reports the value it would change. The speed slider starts at 1, because 0 would
// switch the fan off. A fan that does not report is never drawn on or off (the base says
// "Not reporting").
import { html, nothing, type TemplateResult } from "lit";
import { FAN_FEATURES, flagAttr, hasFeature, numberAttr } from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type ButtonSpec, renderButton, renderButtonRow } from "../base/controls.ts";
import { type Face, ItemCard } from "../base/item-card.ts";
import "../base/slider.ts";

/** The speed as a whole percentage, or null when it is not reported as 0 to 100. */
export function speedOf(item: Item): number | null {
  return numberAttr(item, "percentage", { min: 0, max: 100, whole: true });
}

export class FanCard extends ItemCard {
  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.common;
    const on = meaning(item) === "on";
    const speed = speedOf(item);
    return on
      ? {
          icon: "fan",
          word: t.on,
          tone: "active",
          ...(speed === null ? {} : { detail: t.percent(formatNumber(this.language, speed)) }),
        }
      : { icon: "fan", word: t.off, tone: "idle" };
  }

  protected override controls(item: Item, usable: boolean): TemplateResult {
    const common = messagesFor(this.language).cards.common;
    const t = messagesFor(this.language).cards.fan;
    const on = meaning(item) === "on";
    const specs: ButtonSpec[] = [];
    if (hasFeature(item, on ? FAN_FEATURES.turnOff : FAN_FEATURES.turnOn)) {
      specs.push({
        label: on ? common.turnOff : common.turnOn,
        disabled: !usable,
        onPress: (event) => this.act(event, on ? "turn_off" : "turn_on"),
      });
    }
    const speed = speedOf(item);
    const swing = flagAttr(item, "oscillating");
    return html`
      ${specs.length === 0 ? nothing : renderButtonRow(specs)}
      ${
        on && hasFeature(item, FAN_FEATURES.setSpeed) && speed !== null
          ? html`<snugboard-slider
              label=${t.speed}
              .min=${1}
              .max=${100}
              .step=${1}
              .value=${Math.max(1, speed)}
              .format=${(value: number) => common.percent(formatNumber(this.language, value))}
              language=${this.language}
              ?disabled=${!usable}
              ?busy=${this.busy}
              @slider-commit=${(event: CustomEvent<{ value: number }>) =>
                this.act(event, "set_percentage", { percentage: Math.round(event.detail.value) })}
            ></snugboard-slider>`
          : nothing
      }
      ${
        on && hasFeature(item, FAN_FEATURES.oscillate) && swing !== null
          ? renderButton({
              label: t.oscillation,
              pressed: swing,
              disabled: !usable,
              onPress: (event) => this.act(event, "oscillate", { oscillating: !swing }),
            })
          : nothing
      }
    `;
  }
}

if (!customElements.get("snugboard-fan-card")) {
  customElements.define("snugboard-fan-card", FanCard);
}
