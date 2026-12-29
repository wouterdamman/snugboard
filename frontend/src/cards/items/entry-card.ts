// Stand-in until sub-phase 1.5 builds the entry card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class EntryCard extends StandInCard {}

if (!customElements.get("snugboard-entry-card")) {
  customElements.define("snugboard-entry-card", EntryCard);
}
