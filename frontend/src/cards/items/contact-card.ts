// Stand-in until sub-phase 1.4 builds the contact card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class ContactCard extends StandInCard {}

if (!customElements.get("snugboard-contact-card")) {
  customElements.define("snugboard-contact-card", ContactCard);
}
