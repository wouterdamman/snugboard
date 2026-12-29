// Stand-in until sub-phase 1.4 builds the motion card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class MotionCard extends StandInCard {}

if (!customElements.get("snugboard-motion-card")) {
  customElements.define("snugboard-motion-card", MotionCard);
}
