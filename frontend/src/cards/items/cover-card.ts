// Stand-in until sub-phase 1.4 builds the cover card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class CoverCard extends StandInCard {}

if (!customElements.get("snugboard-cover-card")) {
  customElements.define("snugboard-cover-card", CoverCard);
}
