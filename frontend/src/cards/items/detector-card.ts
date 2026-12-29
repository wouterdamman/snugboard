// The detector card (1.5) for smoke, carbon monoxide, gas, heat and water leaks, display only.
// "Clear" is drawn only when Home Assistant reports `off` for a live sensor; "Detected" is an alarm.
// A sensor that does not report is "Not reporting" with the tone attention (the base does that for
// every safety kind), never clear. There is no control: a person does not silence an alarm here.

import type { ItemKind } from "../../data/kinds.ts";
import { meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import { messagesFor } from "../../i18n/index.ts";
import type { IconName } from "../../icons/icons.ts";
import { type Face, ItemCard } from "../base/item-card.ts";

const ICONS: Readonly<Partial<Record<ItemKind, IconName>>> = {
  smoke: "smoke",
  co: "co",
  gas: "gas",
  heat: "heat",
  water_leak: "leak",
};

export class DetectorCard extends ItemCard {
  protected override face(item: Item): Face {
    const messages = messagesFor(this.language);
    const t = messages.cards.detector;
    // Our own word for the kind: a sensor named "Sensor 3" must not leave a person guessing.
    const detail = messages.kind[item.kind];
    const detected = meaning(item) === "detected";
    const icon = ICONS[item.kind] ?? "attention";
    return detected
      ? { icon: "alarm", word: t.detected, tone: "alarm", detail }
      : { icon, word: t.clear, tone: "idle", detail };
  }
}

if (!customElements.get("snugboard-detector-card")) {
  customElements.define("snugboard-detector-card", DetectorCard);
}
