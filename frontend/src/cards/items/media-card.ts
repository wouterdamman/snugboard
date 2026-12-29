// Stand-in until sub-phase 1.5 builds the media card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class MediaCard extends StandInCard {}

if (!customElements.get("snugboard-media-card")) {
  customElements.define("snugboard-media-card", MediaCard);
}
