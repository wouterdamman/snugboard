// Stand-in until sub-phase 1.5 builds the battery card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class BatteryCard extends StandInCard {}

if (!customElements.get("snugboard-battery-card")) {
  customElements.define("snugboard-battery-card", BatteryCard);
}
