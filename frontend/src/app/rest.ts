// Everything that is not in the first load: the cards, the confirmation dialog and every page but
// the home. One entry, so the page has them all or none.
import "../cards/base/deliberate-dialog.ts";
import "../pages/kind-page.ts";
import "../pages/room-page.ts";
import "../pages/security-page.ts";

/** Says that this is our file, and that it arrived whole (contract 1.9, section 7). */
export const REST = true;
