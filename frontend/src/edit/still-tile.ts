// <snugboard-still-tile>: the tile of a room as a picture of itself, while somebody changes the home. It
// looks like the real one, because it is, but nothing in it can be pressed or gets the focus:
// a person who drags a room must never switch a lamp.
import { RoomTile } from "../cards/room-tile.ts";

export class StillTile extends RoomTile {
  override connectedCallback(): void {
    super.connectedCallback();
    // The room and its buttons are said by the edit mode around it.
    this.setAttribute("aria-hidden", "true");
    this.style.pointerEvents = "none";
    this.style.setProperty("--press", "none");
  }

  protected override updated(): void {
    // `inert` is newer than the browsers that we support.
    for (const button of Array.from(this.shadowRoot?.querySelectorAll("button") ?? []))
      button.tabIndex = -1;
  }

  protected override onOpen(): void {
    // Not even when a script presses it.
  }

  protected override async onLamp(): Promise<void> {
    // The same.
  }
}

if (!customElements.get("snugboard-still-tile")) {
  customElements.define("snugboard-still-tile", StillTile);
}
