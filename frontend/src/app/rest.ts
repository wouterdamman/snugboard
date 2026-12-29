// Every page but the home, with the cards that nearly every page shows. One entry, so the page has
// them all or none. The other cards are in the parts of cards/card-parts.ts, and the confirmation
// dialog comes right after them (`Shell.dialog`).
import "../pages/kind-page.ts";
import "../pages/room-page.ts";
import "../pages/security-page.ts";
import "./shared.ts";

/** Says that this is our file, and that it arrived whole (contract 1.9, section 7). */
export const REST = true;
