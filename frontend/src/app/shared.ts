// What the files that are fetched on demand have in common. Every one of them imports this file, so
// the build puts all of it in two files: one that the first load needs too, and one that comes with
// the first page or card. Without it every pair of files that shares something would get a small file
// of its own, and a page would ask for a dozen files. The check of the bundle counts them
// (scripts/check-bundle.mjs): when it says that there are too many, add the shared file here.

import "./shared-first.ts";
// Not in the first load.
import "./hear-history.ts";
import "../cards/base/age.ts";
import "../cards/base/controls.ts";
import "../cards/base/item-card.ts";
import "../cards/base/kind-icons.ts";
import "../cards/base/start-action.ts";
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
