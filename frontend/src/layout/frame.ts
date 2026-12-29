// <snugboard-frame>: the page frame (contract 1.8, section 2). Three regions: `header`, `nav` and
// the page (the default slot). The owner sets `screen` (from a ScreenController) and, for a
// navigation, `nav-label`. The frame holds no words and no data.
//
// - One `main` landmark. A region without content takes no room and gives no landmark.
// - Phone: the navigation sits at the bottom. Tablet and desktop: at the side. (Placeholder,
//   Wouter decides; see the design guide.)
// - The order of the elements is the order on the screen, so the order of focus is too.
// - The navigation at the bottom floats over the page while it scrolls, so a control that gets
//   the focus under it is scrolled into view (WCAG 2.4.11).
// - Floor of decision 0008: flex and grid without `gap`, no `inset`, `env()` with a line before it.
import { css, html, LitElement, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { scales } from "../design/scales.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { SCREEN_TYPES, type ScreenType } from "./screen.ts";

const RING = scales.line["ring-width"] + scales.line["ring-offset"];

/** The nearest element that scrolls, going up through shadow roots; the page otherwise. */
export function scrollerOf(start: Element): Element {
  let node: Node | null = start;
  while (node) {
    if (node instanceof Element) {
      const overflow = getComputedStyle(node).overflowY;
      if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight)
        return node;
    }
    node = node.parentNode instanceof ShadowRoot ? node.parentNode.host : node.parentNode;
  }
  return document.scrollingElement ?? document.documentElement;
}

export class SnugboardFrame extends LitElement {
  static override properties = {
    screen: { reflect: true },
    navLabel: { attribute: "nav-label" },
  };

  declare screen: ScreenType;
  /** The name of the navigation landmark, in the language of the page. */
  declare navLabel: string | undefined;

  private readonly onFocus = (event: Event): void => {
    // A focus that moves inside one shadow tree is not seen outside that tree. So the frame also
    // listens in every shadow root around the control that has the focus now: the next move passes
    // at least one of them. The same listener twice on one root is one listener.
    for (const node of event.composedPath()) {
      if (node === this) break;
      if (node instanceof ShadowRoot) node.addEventListener("focusin", this.onFocus);
    }
    this.keepFocusClear(event);
  };

  constructor() {
    super();
    this.screen = "phone";
    this.addEventListener("focusin", this.onFocus);
  }

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      [hidden] {
        display: none;
      }
      :host {
        display: flex;
        flex-direction: column;
        /* The sides of a phone with a notch. The first line is for browsers without env(). */
        padding-left: 0;
        padding-left: env(safe-area-inset-left); /* floor-ok: the line before is the fallback */
        padding-right: 0;
        padding-right: env(safe-area-inset-right); /* floor-ok: the line before is the fallback */
      }
      .header {
        padding: var(--sb-space-4) var(--sb-space-4) 0;
      }
      .body {
        display: flex;
        flex-direction: column;
        flex: 1 0 auto;
      }
      .page {
        flex: 1 0 auto;
        min-width: 0;
        padding: 0 var(--sb-space-4) var(--sb-space-4);
      }
      .nav {
        background: var(--sb-surface-card);
        border-top: var(--sb-line-hairline) solid var(--sb-line);
        /* The bottom of a phone with a home bar. The first line is for browsers without env(). */
        padding-bottom: 0;
        padding-bottom: env(safe-area-inset-bottom); /* floor-ok: the line before is the fallback */
        /* Floats at the bottom while the page scrolls, and rests at the end of the page. */
        position: sticky;
        bottom: 0;
        /* A layer of its own: what lies under it is never the target of a tap. */
        z-index: 1;
      }
      /* Tablet and desktop: the navigation at the side, in front of the page in the order. The
         line wraps when the page would get narrower than a tile, so a wide choice on a narrow
         screen stays usable: the navigation then sits above the page, and does not float. */
      :host([screen="tablet"]) .body,
      :host([screen="desktop"]) .body {
        flex-direction: row;
        flex-wrap: wrap;
      }
      :host([screen="tablet"]) .page,
      :host([screen="desktop"]) .page {
        flex: 1 1 calc(var(--sb-height-tile-tablet) * 1.5 + var(--sb-space-4) * 2);
      }
      :host([screen="tablet"]) .nav,
      :host([screen="desktop"]) .nav {
        position: static;
        flex: 0 0 calc(var(--sb-height-control) * 4 - var(--sb-space-2));
        max-width: 100%;
        padding-bottom: 0;
        border-top: 0;
        border-right: var(--sb-line-hairline) solid var(--sb-line);
      }
    `,
  ];

  /** Whether the owner put anything in a region. Whitespace is nothing. */
  private filled(name: string): boolean {
    return Array.from(this.childNodes).some((node) =>
      node instanceof Element
        ? (node.getAttribute("slot") ?? "") === name
        : name === "" && node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
    );
  }

  private redraw = () => this.requestUpdate();

  /** The navigation at the bottom must not cover the control that has the focus. */
  private keepFocusClear(event: Event): void {
    if (this.screen !== "phone") return;
    const path = event.composedPath();
    const target = path[0];
    if (!(target instanceof Element)) return;
    if (
      path.some(
        (node) => node instanceof Element && node.parentNode === this && node.slot === "nav",
      )
    )
      return;
    requestAnimationFrame(() => {
      const nav = this.shadowRoot?.querySelector<HTMLElement>(".nav");
      if (!nav || nav.hidden || getComputedStyle(nav).position !== "sticky") return;
      const bar = nav.getBoundingClientRect();
      const box = target.getBoundingClientRect();
      if (box.bottom + RING <= bar.top || box.top >= bar.bottom) return;
      scrollerOf(this).scrollTop += box.bottom + RING - bar.top;
    });
  }

  private navigation(): TemplateResult {
    return html`<nav
      class="nav"
      ?hidden=${!this.filled("nav")}
      aria-label=${ifDefined(this.navLabel)}
    >
      <slot name="nav" @slotchange=${this.redraw}></slot>
    </nav>`;
  }

  private page(): TemplateResult {
    return html`<main class="page" ?hidden=${!this.filled("")}>
      <slot @slotchange=${this.redraw}></slot>
    </main>`;
  }

  protected override render(): TemplateResult {
    const type = SCREEN_TYPES.includes(this.screen) ? this.screen : "phone";
    // The order in the tree is the order on the screen and the order of focus.
    const body =
      type === "phone"
        ? html`${this.page()}${this.navigation()}`
        : html`${this.navigation()}${this.page()}`;
    return html`<header class="header" ?hidden=${!this.filled("header")}>
        <slot name="header" @slotchange=${this.redraw}></slot>
      </header>
      <div class="body">${body}</div>`;
  }
}

if (!customElements.get("snugboard-frame")) {
  customElements.define("snugboard-frame", SnugboardFrame);
}
