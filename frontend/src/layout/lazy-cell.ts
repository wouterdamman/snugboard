// <snugboard-lazy-cell>: one cell of a card grid that draws its content late. A page with hundreds of
// cards draws the ones on the screen and a margin around it first, and the rest in small portions
// when the browser is idle (contract 1.4 to 1.7, section 9). The cell is the grid cell and the list
// item: give it `role="listitem"` (and `data-span` where a card takes two columns) as a child of
// <snugboard-grid>, and set `content` to a function that makes the content.
//
// Rules the cell keeps:
// - An undrawn cell keeps room (`size`), so the page does not jump while it is scrolled.
// - Once drawn, a cell stays drawn: focus, a message and an open dialog are never lost to scrolling.
// - Every cell is drawn in the end, in the order of the page, so find in page, a screen reader and
//   print see every card. Until then an undrawn cell says `aria-busy="true"`. A person on the
//   keyboard is never held up: the cells after the one with the focus are drawn first (`AHEAD`).
// - Printing draws everything at once. Nothing is drawn while the page is hidden.
// - Without IntersectionObserver (Chrome 67 and Safari 15.4 have it, the floor is lower for nothing)
//   the portions alone draw everything.
import { css, LitElement, nothing, type TemplateResult } from "lit";

/** Cells that the portion of one idle moment draws. Measured on the speed profile: see the contract. */
export const PORTION = 8;
/** Cells after the one with the focus that are drawn at once, so the next Tab stop exists. */
export const AHEAD = 24;
/**
 * How far outside the screen a cell is drawn, as a share of the screen height. Not for the first
 * draw: what is on the screen comes first and alone, the margin follows in the first idle moment.
 */
const MARGIN = "100% 0px";

/** What the cell needs to know; never data of the house. */
export type LazyCellSize = "row" | "tool" | "normal" | "tall";

/** Every cell of the page in the order of the page, and the ones that wait. */
const all = new Set<SnugboardLazyCell>();
let waiting: SnugboardLazyCell[] = [];
let observer: IntersectionObserver | null = null;
/** The first cells are drawn, so the observer looks past the screen now. */
let wide = false;
/** The observer has said which cells are on the screen. */
let looked = false;
/** The square pixels of the cells that were drawn at once, before the observer spoke. */
let early = 0;
/** About how much of the screen a cell takes, in square pixels: 8 lamps on a phone, 24 on a tablet. */
const AREA_PX: Readonly<Record<LazyCellSize, number>> = {
  row: 20_000,
  tool: 25_000,
  normal: 40_000,
  tall: 120_000,
};

/**
 * True for the first cells of a page, as many as fill the screen by a rough count. They are drawn in
 * the turn that adds them. Without that the browser first lays out and paints empty cells, and asks
 * again each time that a drawn card is lower than its empty cell and lets the next one in.
 */
function isEarly(size: LazyCellSize): boolean {
  if (looked || document.hidden) return false;
  early += AREA_PX[size];
  return early <= window.innerWidth * window.innerHeight;
}
let timer: ReturnType<typeof setTimeout> | number | null = null;
let printing = false;

/** A time to draw the next portion: when idle where the browser can say so, else a short wait. */
function later(step: () => void): void {
  const idle = (window as { requestIdleCallback?: (f: () => void, o: object) => number })
    .requestIdleCallback;
  timer = idle ? idle(step, { timeout: 500 }) : setTimeout(step, 50);
}

function stopTimer(): void {
  if (timer === null) return;
  const cancel = (window as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
  if (cancel && typeof timer === "number") cancel(timer);
  else clearTimeout(timer);
  timer = null;
}

/** Draws one portion, then asks for the next. Stops while the page is hidden. */
function portion(): void {
  timer = null;
  if (document.hidden) return;
  waiting = waiting.filter((cell) => !cell.drawn && cell.isConnected);
  if (observer !== null && !wide) {
    // The cells on the screen are drawn (the observer has spoken): look further than the screen.
    if (looked) {
      wide = true;
      observer.disconnect();
      observer = new IntersectionObserver(entered, { rootMargin: MARGIN });
      for (const cell of waiting) observer.observe(cell);
    }
    if (waiting.length > 0) later(portion);
    return;
  }
  for (const cell of waiting.splice(0, PORTION)) cell.drawNow();
  if (waiting.length > 0) later(portion);
}

function schedule(): void {
  if (timer === null && waiting.length > 0 && !document.hidden) later(portion);
}

function entered(entries: IntersectionObserverEntry[]): void {
  looked = true;
  for (const entry of entries) {
    if (entry.isIntersecting) (entry.target as SnugboardLazyCell).drawNow();
  }
}

/** Draws the cells that follow `cell` in the page, so a Tab stop is always there. */
function drawAfter(cell: SnugboardLazyCell): void {
  let seen = false;
  let left = AHEAD;
  for (const other of all) {
    if (other === cell) seen = true;
    else if (seen && !other.drawn) {
      other.drawNow();
      left -= 1;
    }
    if (left === 0) return;
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopTimer();
    else schedule();
  });
  // Print everything, also what is far below the screen. The draw is synchronous, and the cards
  // inside finish in the microtasks that follow this handler, before the page is laid out for print.
  window.addEventListener("beforeprint", () => {
    printing = true;
    for (const cell of all) cell.drawNow();
  });
  window.addEventListener("afterprint", () => {
    printing = false;
  });
}

export class SnugboardLazyCell extends LitElement {
  static override properties = {
    content: { attribute: false },
    size: { reflect: true },
    drawn: { type: Boolean, reflect: true },
  };

  /** Makes the content. It is called when the cell is drawn, and again when the owner renders again. */
  declare content: () => TemplateResult | typeof nothing;
  /** The room that an undrawn cell keeps. `tall` for cards that are about twice as high, `row` for a line of a list, `tool` for one that operates something. */
  declare size: LazyCellSize;
  declare drawn: boolean;

  static override styles = css`
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      min-width: 0;
    }
    :host(:not([drawn])) {
      min-height: var(--sb-height-tile-tablet);
    }
    :host(:not([drawn])[size="tall"]) {
      min-height: calc(var(--sb-height-tile-tablet) * 2);
    }
    :host(:not([drawn])[size="row"]) {
      min-height: var(--sb-height-row);
    }
    :host(:not([drawn])[size="tool"]) {
      min-height: calc(var(--sb-height-tap-min) + var(--sb-space-2) * 2);
    }
  `;

  constructor() {
    super();
    this.content = () => nothing;
    this.size = "normal";
    this.drawn = false;
    this.addEventListener("focusin", () => drawAfter(this));
  }

  /** Draws now, in this very turn. A cell that is drawn stays drawn. */
  drawNow(): void {
    if (this.drawn) return;
    this.drawn = true;
    this.removeAttribute("aria-busy");
    observer?.unobserve(this);
    if (this.isConnected) this.performUpdate();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    all.add(this);
    if (this.drawn) return;
    this.setAttribute("aria-busy", "true");
    if (printing || isEarly(this.size)) {
      this.drawNow();
      return;
    }
    if (typeof IntersectionObserver !== "undefined") {
      observer ??= new IntersectionObserver(entered);
      observer.observe(this);
    }
    waiting.push(this);
    schedule();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    all.delete(this);
    observer?.unobserve(this);
    if (all.size === 0) {
      // The page is gone. The next one starts with its own screen again.
      observer?.disconnect();
      observer = null;
      wide = false;
      looked = false;
      early = 0;
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    return this.drawn ? this.content() : nothing;
  }
}

if (!customElements.get("snugboard-lazy-cell")) {
  customElements.define("snugboard-lazy-cell", SnugboardLazyCell);
}
