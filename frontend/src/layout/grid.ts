// <snugboard-grid>: tiles in equal columns (contract 1.8, section 2). As many columns as fit, and
// no tile is narrower than the tile width of today (1.5 times the tablet tile height, 177 px, over
// the 150 px of the contract), so at 320 px there is one column. Every child of the grid is a grid
// cell that its content fills, so the tiles of one row are equally high when one of them grows.
// The owner gives the grid `role="list"` and its children `role="listitem"` when it is a list.
// `grid-gap` and not flex `gap`, because of the browser floor (decision 0008).
import { css, html, LitElement, type TemplateResult } from "lit";
import { baseStyles } from "../design/styles.ts";

const spanOf = (tile: Element) => Number(tile.getAttribute("data-span"));

export class SnugboardGrid extends LitElement {
  static override styles = [
    baseStyles,
    css`
      :host {
        display: grid;
        grid-template-columns: repeat(
          auto-fill,
          minmax(var(--sb-grid-min, calc(var(--sb-height-tile-tablet) * 1.5)), 1fr)
        );
        grid-gap: var(--sb-grid-gap, var(--sb-space-3));
      }
      ::slotted(*) {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        min-width: 0;
      }
      /*
       * A child that asks for more columns (data-span on the child: 2 for a wide card, the number of
       * its rooms for a floor) gets as many as the grid has, which the grid measures itself: a
       * one-column grid never gets a second one. No dense packing: a hole is better than a screen order that is
       * not the focus order.
       */
      :host([data-columns]) ::slotted([data-span]) {
        grid-column: span var(--sb-span, 1);
      }
    `,
  ];

  static override properties = { spans: {} };

  /** The columns that the children use in the row that uses most: they go in order, none is moved up. */
  private widest(columns: number): number {
    let row = 0;
    let most = 0;
    for (const tile of Array.from(this.children)) {
      const span = Math.min(spanOf(tile) || 1, columns);
      row = row + span > columns ? span : row + span;
      most = Math.max(most, row);
    }
    return most;
  }

  /** The spans of the children as a text, for an owner that changes them. Only a change of it counts. */
  declare spans: string | undefined;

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

  protected override updated(): void {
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
    const wide = Array.from(this.children).filter((tile) => spanOf(tile) > 1) as HTMLElement[];
    if (wide.length === 0 && this.spans === undefined) return;
    delete this.dataset.columns;
    this.style.gridTemplateColumns = "";
    let tracks = getComputedStyle(this).gridTemplateColumns.split(" ");
    // A grid that says its spans fills its width: no strip stays empty that no row uses.
    const used = this.spans === undefined ? tracks.length : this.widest(tracks.length);
    if (used < tracks.length && used * 2 >= tracks.length) {
      this.style.gridTemplateColumns = `repeat(${used}, minmax(0, 1fr))`;
      tracks = tracks.slice(0, used);
    }
    if (tracks.length >= 2 && tracks.every((track) => Number.parseFloat(track) > 0)) {
      for (const tile of wide)
        tile.style.setProperty("--sb-span", String(Math.min(spanOf(tile), tracks.length)));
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
