import { PANEL_ELEMENT } from "./constants.ts";
import { SnugboardPanel } from "./panel.ts";

if (!customElements.get(PANEL_ELEMENT)) {
  customElements.define(PANEL_ELEMENT, SnugboardPanel);
}
