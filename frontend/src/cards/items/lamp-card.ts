// Stand-in until sub-phase 1.4 builds the lamp card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class LampCard extends StandInCard {}

if (!customElements.get("snugboard-lamp-card")) {
  customElements.define("snugboard-lamp-card", LampCard);
}
