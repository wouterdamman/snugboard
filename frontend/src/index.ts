import { PANEL_ELEMENT } from "./constants.ts";
import { SnugboardPanel } from "./panel.ts";
import { registerPanel } from "./register.ts";

try {
  registerPanel(customElements, PANEL_ELEMENT, SnugboardPanel);
} catch (error) {
  // Still thrown, so that it shows in the console; the page also gets a text for the person. That
  // text is a file of its own, because nearly nobody ever sees it.
  void import("./name-taken.ts").then((part) => part.showNameTaken(document, window));
  throw error;
}
