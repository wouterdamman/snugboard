// Stand-in until sub-phase 1.5 builds the vacuum card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class VacuumCard extends StandInCard {}

if (!customElements.get("snugboard-vacuum-card")) {
  customElements.define("snugboard-vacuum-card", VacuumCard);
}
