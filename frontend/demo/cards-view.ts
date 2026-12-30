// The view "Cards" of the demo (`?view=cards`): every card of the house, grouped by kind, driven by
// the live demo source. The confirmation dialog and the history dialog live in the root; this view
// only gives the cards what they need. A name is hostile input and goes in as text only.
import { css, html, LitElement, type TemplateResult } from "lit";
import "../src/app/shared.ts";

export { hearHistory } from "../src/app/hear-history.ts";

import type { DeliberateDialog } from "../src/cards/base/deliberate-dialog.ts";
import { noticeStyles, renderNotice } from "../src/cards/base/notice.ts";
import { renderCard, spanOf } from "../src/cards/card-for.ts";
import { modelOf } from "../src/data/cache.ts";
import { ITEM_KINDS, type ItemKind, SAFETY_KINDS } from "../src/data/kinds.ts";
import type { Item } from "../src/data/types.ts";
import { baseStyles } from "../src/design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../src/home/types.ts";
import { messagesFor } from "../src/i18n/index.ts";
import "../src/layout/grid.ts";
import "../src/layout/lazy-cell.ts";
import { DEMO_CODE } from "./services.ts";
import { demoStrings } from "./strings.ts";

/** A house with thousands of things shows this many cards of one kind and says how many are left. */
const MAX_PER_KIND = 60;

/** Kinds whose card is about twice as high as the others: their cells keep more room until drawn. */
const TALL_KINDS: readonly ItemKind[] = ["camera", "media", "climate"];

/** Settings and diagnostics are left out; a safety kind stays, hidden or not. */
function shown(item: Item): boolean {
  if (SAFETY_KINDS.includes(item.kind)) return true;
  return !item.entity.hidden && item.entity.category === null;
}

export class DemoCards extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    dialog: { attribute: false },
    language: {},
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare dialog: Pick<DeliberateDialog, "open"> | null;
  declare language: "en" | "nl";

  static override styles = [
    baseStyles,
    noticeStyles,
    css`
      h2 {
        margin: var(--sb-space-6) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
        color: var(--sb-text-secondary);
        overflow-wrap: anywhere;
      }
      p {
        margin: var(--sb-space-2) 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
      }
    `,
  ];

  constructor() {
    super();
    this.dialog = null;
    this.language = "en";
  }

  private group(kind: ItemKind, items: readonly Item[], t: ReturnType<typeof demoStrings>) {
    const now = () => this.source?.serverNow() ?? null;
    const context = {
      home: this.home,
      source: this.source,
      dialog: this.dialog,
      language: this.language,
      now,
    };
    const word = messagesFor(this.language).kind[kind];
    const more = items.length - MAX_PER_KIND;
    return html`<section data-kind=${kind}>
      <h2>${word}</h2>
      <snugboard-grid role="list">
        ${items.slice(0, MAX_PER_KIND).map(
          (item) => html`<snugboard-lazy-cell
            role="listitem"
             data-span=${spanOf(item)}
            size=${TALL_KINDS.includes(kind) ? "tall" : "normal"}
            .content=${() => renderCard(item, context)}
          ></snugboard-lazy-cell>`,
        )}
      </snugboard-grid>
      ${more > 0 ? html`<p>${t.moreCards(more)}</p>` : ""}
    </section>`;
  }

  protected override render(): TemplateResult {
    const t = demoStrings(this.language);
    const home = this.home;
    if (home === undefined || home.freshness === "loading") {
      return html`<p>${renderNotice("loading", this.language)}</p>`;
    }
    const byKind = new Map<ItemKind, Item[]>();
    for (const item of modelOf(home).items.values()) {
      if (!shown(item)) continue;
      const list = byKind.get(item.kind);
      if (list) list.push(item);
      else byKind.set(item.kind, [item]);
    }
    return html`<p>${t.demoCode(DEMO_CODE)}</p>
      ${ITEM_KINDS.filter((kind) => byKind.has(kind)).map((kind) =>
        this.group(kind, byKind.get(kind) ?? [], t),
      )}`;
  }
}

if (!customElements.get("snugboard-demo-cards")) {
  customElements.define("snugboard-demo-cards", DemoCards);
}
