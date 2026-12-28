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
      <button type="button"></button>
    </main>`;
  }
}
