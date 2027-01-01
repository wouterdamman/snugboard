// The things of a section on a page (decision 0025): what a person operates is a card in a grid, and
// what only tells something or only switches is a line in one list card. Shared by every page.
import { css, html, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { type CardContext, isRow, renderCard, spanOf } from "../cards/card-for.ts";
import type { ItemKind } from "../data/kinds.ts";
import type { Item } from "../data/types.ts";
import "../layout/grid.ts";
import "../layout/lazy-cell.ts";

/** Kinds whose card is about twice as high as the others: their cells keep more room until drawn. */
const TALL_KINDS: readonly ItemKind[] = ["camera", "media", "climate"];

/** How many cells a section takes: a card each, and one for all the lines together. */
export function cellCount(items: readonly Item[]): number {
  const cards = items.filter((item) => !isRow(item)).length;
  return cards + (cards < items.length ? 1 : 0);
}

/** About how high it will be. What a person operates on a line is higher than what only tells something. */
function sizeOf({ kind }: Item, form: "card" | "row") {
  if (form === "row") return kind === "switch" || kind === "control" ? "tool" : "row";
  return TALL_KINDS.includes(kind) ? "tall" : "normal";
}

/** Every thing is a lazy cell, a line too: the page draws it in time and sees when it moves (0024). */
const cells = (items: readonly Item[], context: CardContext, form: "card" | "row") =>
  repeat(
    items,
    (item) => item.id,
    (item) => html`<snugboard-lazy-cell
      role="listitem"
      data-span=${form === "row" ? 1 : spanOf(item)}
      size=${sizeOf(item, form)}
      .content=${() => renderCard(item, context, form)}
    ></snugboard-lazy-cell>`,
  );

const list = (rows: readonly Item[], context: CardContext) =>
  html`<div class="list" role="list">${cells(rows, context, "row")}</div>`;

/** Cards, and then the lines. The lines of lamps stand between the cards of the lamps. */
export function renderCells(items: readonly Item[], context: CardContext): TemplateResult {
  const cards = items.filter((item) => !isRow(item));
  const rows = items.filter(isRow);
  if (cards.length === 0) return list(rows, context);
  const lamps = cards.every((item) => item.kind === "light" || item.kind === "light_group");
  const between = lamps && rows.length > 0;
  return html`<snugboard-grid class="cards" role="list" ?data-lamps=${lamps}>${cells(cards, context, "card")}${
    between ? html`<div role="listitem">${list(rows, context)}</div>` : ""
  }</snugboard-grid>${between || rows.length === 0 ? "" : list(rows, context)}`;
}

/** What needs attention keeps its order, the worst first: cards and lines follow each other. */
export function renderInOrder(items: readonly Item[], context: CardContext): TemplateResult {
  const runs: Item[][] = [];
  for (const item of items) {
    const run = runs[runs.length - 1];
    if (run?.[0] !== undefined && isRow(run[0]) === isRow(item)) run.push(item);
    else runs.push([item]);
  }
  return html`${runs.map((run) => renderCells(run, context))}`;
}

export const cellStyles = css`
  :host {
    /* A card with a line of name and value needs more room than a room tile. */
    --sb-grid-min: calc(var(--sb-height-tile-tablet) * 2.4);
  }
  .cards[data-lamps] {
    align-items: start;
  }
  .list {
    padding: var(--sb-space-1) 0;
    background: var(--sb-surface-card);
    border: var(--sb-line-hairline) solid var(--sb-line);
    border-radius: var(--sb-radius-card);
  }
  .cards + .list,
  .list + .cards {
    margin-top: var(--sb-space-3);
  }
  .list > * + *::before {
    content: "";
    margin: 0 var(--sb-space-4);
    border-top: var(--sb-line-hairline) solid var(--sb-line);
  }
  /*
   * Two columns when two of 22 em of the body text fit, else one
   * under the other in the same order. In em, so double text gives one column again.
   */
  .columns {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    margin: calc(var(--sb-space-4) * -1) calc(var(--sb-space-4) * -1) 0;
  }
  .column {
    flex: 1.3 1 calc(var(--sb-font-size-body) * 22);
    min-width: 0;
    max-width: calc(100% - var(--sb-space-4) * 2);
    margin: 0 var(--sb-space-4);
  }
  /* The first heading of each column has its full space, also where the columns stack. */
  .column section:first-of-type h2 {
    margin-top: var(--sb-space-6);
  }
  .column + .column {
    flex-grow: 1;
  }
`;
