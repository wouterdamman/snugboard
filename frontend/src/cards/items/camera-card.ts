// Stand-in until sub-phase 1.5 builds the camera card. Replace this whole file.
import { StandInCard } from "../base/stand-in.ts";

export class CameraCard extends StandInCard {}

if (!customElements.get("snugboard-camera-card")) {
  customElements.define("snugboard-camera-card", CameraCard);
}
