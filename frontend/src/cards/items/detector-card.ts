// Stand-in until sub-phase 1.5 builds the detector card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class DetectorCard extends StandInCard {}

if (!customElements.get("snugboard-detector-card")) {
  customElements.define("snugboard-detector-card", DetectorCard);
}
