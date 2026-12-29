// The vacuum card (1.5): the state in our words, and the controls that `supported_features` has.
// `error` has the tone attention and its own icon and word, never idle. The battery shows when
// Home Assistant gives a number from 0 to 100.
import { nothing, type TemplateResult } from "lit";
import { hasFeature, numberAttr, VACUUM_FEATURES } from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import type { IconName } from "../../icons/icons.ts";
import { type ButtonSpec, renderButtonRow } from "../base/controls.ts";
import { type Face, ItemCard } from "../base/item-card.ts";

export class VacuumCard extends ItemCard {
  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.vacuum;
    const state = meaning(item) as keyof typeof t.states;
    const level = numberAttr(item, "battery_level", { min: 0, max: 100 });
    const detail =
      level === null ? {} : { detail: t.battery(formatNumber(this.language, Math.round(level))) };
    return {
      icon: state === "error" ? "attention" : "vacuum",
      word: t.states[state],
      tone: state === "error" ? "attention" : state === "cleaning" ? "active" : "idle",
      ...detail,
    };
  }

  protected override controls(item: Item, usable: boolean): TemplateResult | typeof nothing {
    const t = messagesFor(this.language).cards.vacuum;
    const state = meaning(item);
    const specs: ButtonSpec[] = [];
    const add = (label: string, service: string, icon: IconName) =>
      specs.push({
        label,
        icon,
        disabled: !usable,
        onPress: (event) => this.act(event, service),
      });
    const cleaning = state === "cleaning";
    if (cleaning && hasFeature(item, VACUUM_FEATURES.pause)) add(t.pause, "pause", "pause");
    if (!cleaning && hasFeature(item, VACUUM_FEATURES.start)) add(t.start, "start", "play");
    if (
      (cleaning || state === "paused" || state === "returning") &&
      hasFeature(item, VACUUM_FEATURES.stop)
    ) {
      add(t.stop, "stop", "stop");
    }
    if (
      state !== "docked" &&
      state !== "returning" &&
      hasFeature(item, VACUUM_FEATURES.returnHome)
    ) {
      add(t.dock, "return_to_base", "home");
    }
    if (hasFeature(item, VACUUM_FEATURES.locate)) add(t.locate, "locate", "vacuum");
    return specs.length === 0 ? nothing : renderButtonRow(specs);
  }
}

if (!customElements.get("snugboard-vacuum-card")) {
  customElements.define("snugboard-vacuum-card", VacuumCard);
}
