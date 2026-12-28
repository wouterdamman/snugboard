import { PANEL_ELEMENT } from "./constants.ts";
import { SnugboardPanel } from "./panel.ts";
import { registerPanel } from "./register.ts";

registerPanel(customElements, PANEL_ELEMENT, SnugboardPanel);
