// Stand-in until sub-phase 1.6 builds the fallback card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class FallbackCard extends StandInCard {}

if (!customElements.get("snugboard-fallback-card")) {
  customElements.define("snugboard-fallback-card", FallbackCard);
}
