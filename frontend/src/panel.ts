import { html, LitElement } from "lit";
import type { Hass, PanelInfo, Route } from "./types.ts";

/**
 * The Snugboard panel. Home Assistant sets four properties: hass, narrow, route
 * and panel. The panel reads nothing else from the page (contract 0.1, section 2).
 */
export class SnugboardPanel extends LitElement {
  static override properties = {
    hass: { attribute: false },
    narrow: { type: Boolean },
    route: { attribute: false },
    panel: { attribute: false },
  };

  /** Marks this class, so a second copy of the bundle can tell it is not a stranger. */
  static readonly snugboardPanel = true;

  declare hass: Hass | undefined;
  declare narrow: boolean;
  declare route: Route | undefined;
  declare panel: PanelInfo | undefined;

  constructor() {
    super();
    this.narrow = false;
  }

  protected override render() {
    return html`<main data-narrow=${String(this.narrow)}>
      <h1>Snugboard</h1>
    </main>`;
  }
}
