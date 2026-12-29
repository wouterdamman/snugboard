// Stand-in until sub-phase 1.5 builds the alarm card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class AlarmCard extends StandInCard {}

if (!customElements.get("snugboard-alarm-card")) {
  customElements.define("snugboard-alarm-card", AlarmCard);
}
