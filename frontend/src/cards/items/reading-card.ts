// Stand-in until sub-phase 1.4 builds the reading card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class ReadingCard extends StandInCard {}

if (!customElements.get("snugboard-reading-card")) {
  customElements.define("snugboard-reading-card", ReadingCard);
}
