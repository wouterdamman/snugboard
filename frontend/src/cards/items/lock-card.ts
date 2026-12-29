// Stand-in until sub-phase 1.5 builds the lock card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class LockCard extends StandInCard {}

if (!customElements.get("snugboard-lock-card")) {
  customElements.define("snugboard-lock-card", LockCard);
}
