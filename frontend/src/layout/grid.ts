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
      }
      ::slotted(*) {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        min-width: 0;
      }
      /*
       * A tile that asks for two columns (data-span="2" on the child, contract 1.4 to 1.7) gets them
       * only when the grid has two columns, which the grid measures itself: a one-column grid
       * never gets a second one. No dense packing: a hole is better than a screen order that is
       * not the focus order.
       */
      :host([data-columns]) ::slotted([data-span="2"]) {
        grid-column: span 2;
      }
    `,
  ];

  private stop: (() => void) | undefined;

  override connectedCallback(): void {
    super.connectedCallback();
    // Measured now, before the first paint, so a wide tile does not jump. Width only: the span
    // changes heights and never the width of the grid, so this cannot loop.
    this.count();
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(() => this.count());
      observer.observe(this);
      this.stop = () => observer.disconnect();
    } else {
      const onResize = () => this.count();
      window.addEventListener("resize", onResize);
      this.stop = () => window.removeEventListener("resize", onResize);
    }
  }

  override disconnectedCallback(): void {
    this.stop?.();
    this.stop = undefined;
    super.disconnectedCallback();
  }

  protected override firstUpdated(): void {
    // The grid may have been connected before its parent drew the slot it sits in.
    this.count();
  }

  /**
   * Two or more columns. The span is switched off while counting: a tile that spans two columns
   * makes the grid add an implicit second track, and that track is in the computed list, so a
   * grid that had two would never see that it has one again.
   * Only a grid with such a tile measures: every measurement makes the browser lay out the page, and
   * a page of a huge house has a grid for each of its rooms.
   */
  private count(): void {
    if (!Array.from(this.children).some((tile) => tile.getAttribute("data-span") === "2")) return;
    delete this.dataset.columns;
    const tracks = getComputedStyle(this).gridTemplateColumns.split(" ");
    if (tracks.length >= 2 && tracks.every((track) => Number.parseFloat(track) > 0)) {
      this.dataset.columns = String(tracks.length);
    }
  }

  protected override render(): TemplateResult {
    return html`<slot @slotchange=${() => this.count()}></slot>`;
  }
}

if (!customElements.get("snugboard-grid")) {
  customElements.define("snugboard-grid", SnugboardGrid);
}
