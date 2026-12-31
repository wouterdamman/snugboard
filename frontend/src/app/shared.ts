// What the files that are fetched on demand have in common. Every one of them imports this file, so
// the build puts all of it in two files: one that the first load needs too, and one that comes with
// the first page or card. Without it every pair of files that shares something would get a small file
// of its own, and a page would ask for a dozen files. The check of the bundle counts them
// (scripts/check-bundle.mjs): when it says that there are too many, add the shared file here.

// Also in the first load.
import "./address.ts";
import "./kept-editor.ts";
import "../cards/base/action.ts";
import "../cards/base/start-action.ts";
import "../cards/base/notice.ts";
import "../cards/base/text.ts";
import "../cards/card-parts.ts";
import "../cards/lamps.ts";
import "../cards/load-failure.ts";
import "../cards/room-state.ts";
import "../cards/room-tile.ts";
import "../data/cache.ts";
import "../data/meaning.ts";
import "../data/number-attr.ts";
import "../data/security.ts";
import "../data/settings.ts";
import "../design/look.ts";
import "../design/styles.ts";
import "../home/deliberate.ts";
import "../i18n/first.ts";
import "../i18n/format.ts";
import "../i18n/security-line.ts";
import "../i18n/words.ts";
import "../icons/first.ts";
import "../layout/frame.ts";
import "../layout/grid.ts";
import "../layout/screen.ts";
import "../pages/heading.ts";
import "../pages/home-page.ts";
import "../pages/keep-place.ts";
import "lit/directives/repeat.js";
// Not in the first load.
import "./hear-history.ts";
import "../cards/base/age.ts";
import "../cards/base/controls.ts";
import "../cards/base/item-card.ts";
import "../cards/base/kind-icons.ts";
import "../cards/base/wide.ts";
import "../cards/card-for.ts";
import "../cards/history-event.ts";
import "../data/features.ts";
import "../data/order.ts";
import "../data/security-page.ts";
import "../i18n/format-date.ts";
import "../i18n/index.ts";
import "../icons/icons.ts";
import "../layout/lazy-cell.ts";
import "../pages/cells.ts";
import "../pages/quiet-order.ts";
