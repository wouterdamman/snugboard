// Stand-in until sub-phase 1.5 builds the fan card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class FanCard extends StandInCard {}

if (!customElements.get("snugboard-fan-card")) {
  customElements.define("snugboard-fan-card", FanCard);
}
