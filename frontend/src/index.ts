import { PANEL_ELEMENT } from "./constants.ts";
import { showNameTaken } from "./name-taken.ts";
import { SnugboardPanel } from "./panel.ts";
import { registerPanel } from "./register.ts";

try {
  registerPanel(customElements, PANEL_ELEMENT, SnugboardPanel);
} catch (error) {
  // Still thrown, so that it shows in the console; the page also gets a text for the person.
  showNameTaken(document, window);
  throw error;
}
