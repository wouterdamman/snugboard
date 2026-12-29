// Stand-in until sub-phase 1.5 builds the climate card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class ClimateCard extends StandInCard {}

if (!customElements.get("snugboard-climate-card")) {
  customElements.define("snugboard-climate-card", ClimateCard);
}
