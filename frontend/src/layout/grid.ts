// <snugboard-grid>: tiles in equal columns (contract 1.8, section 2). As many columns as fit, and
// no tile is narrower than the tile width of today (1.5 times the tablet tile height, 177 px, over
// the 150 px of the contract), so at 320 px there is one column. Every child of the grid is a grid
// cell that its content fills, so the tiles of one row are equally high when one of them grows.
// The owner gives the grid `role="list"` and its children `role="listitem"` when it is a list.
// `grid-gap` and not flex `gap`, because of the browser floor (decision 0008).
import { css, html, LitElement, type TemplateResult } from "lit";
import { baseStyles } from "../design/styles.ts";

export class SnugboardGrid extends LitElement {
  static override styles = [
    baseStyles,
    css`
      :host {
        display: grid;
        grid-template-columns: repeat(
          auto-fill,
          minmax(calc(var(--sb-height-tile-tablet) * 1.5), 1fr)
        );
        grid-gap: var(--sb-space-3);
        /* A wide tile can fill a hole that a later, narrow tile leaves (reading order stays in the DOM). */
        grid-auto-flow: row dense;
      }
      ::slotted(*) {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        min-width: 0;
      }
      /* A tile with many controls takes two columns where there is room for two: from 420 px of window on. */
      @media (min-width: 420px) {
        ::slotted([data-span="2"]) {
          grid-column: span 2;
        }
      }
    `,
  ];

  protected override render(): TemplateResult {
    return html`<slot></slot>`;
  }
}

if (!customElements.get("snugboard-grid")) {
  customElements.define("snugboard-grid", SnugboardGrid);
}
