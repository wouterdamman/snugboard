// The entry of the layout test page: a small host that uses the frame, the grid and the screen
// controller the way the panel will, with a navigation and a header, which the demo does not have yet.
// The address says what is in it: ?nav=1&header=1&tiles=12&persist=1&narrow=1&span=0,2&box=300
// (`span` lists the tiles that ask for two columns, `box` is the width of the grid in px).
import { css, html, LitElement, type TemplateResult } from "lit";
import { baseStyles, focusStyles, themeStyles } from "../../src/design/styles.ts";
import "../../src/layout/frame.ts";
import "../../src/layout/grid.ts";
import { ScreenController } from "../../src/layout/screen-controller.ts";

const query = new URLSearchParams(location.search);
const flag = (name: string) => query.get(name) === "1";
/** How often the screen type that the frame got has changed, counting the first one. */
const stats = { changes: 0 };
let last = "";

declare global {
  interface Window {
    __layout: { host: LayoutHost; controller: ScreenController; stats: { changes: number } };
  }
}

class LayoutHost extends LitElement {
  static override styles = [
    themeStyles,
    baseStyles,
    focusStyles,
    css`
      :host {
        display: block;
        background: var(--sb-surface-page);
        color: var(--sb-text-primary);
      }
      /* A scroll bar that comes and goes: a page of this type is narrower than the window. */
      :host([data-narrow]) {
        margin-right: var(--sb-space-6);
      }
      button,
      a {
        min-height: var(--sb-height-tap-min);
        min-width: var(--sb-height-tap-min);
        color: inherit;
      }
      a {
        display: inline-flex;
        align-items: center;
        padding: 0 var(--sb-space-2);
      }
      button {
        background: var(--sb-surface-control);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
      }
      .tile {
        box-sizing: border-box;
        min-height: var(--sb-height-tile-tablet);
        padding: var(--sb-space-3);
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .tile button {
        width: 100%;
      }
      ul {
        list-style: none;
        margin: 0;
        padding: var(--sb-space-3);
      }
    `,
  ];

  readonly controller = new ScreenController(this, { persist: flag("persist") });

  override connectedCallback(): void {
    super.connectedCallback();
    this.setAttribute("data-theme", "black");
  }

  protected override render(): TemplateResult {
    const tiles = Number(query.get("tiles") ?? 6);
    const spans = (query.get("span") ?? "").split(",").map(Number);
    const box = query.get("box") === null ? null : Number(query.get("box"));
    const screen = this.controller.screen;
    if (screen !== last) {
      last = screen;
      stats.changes += 1;
    }
    if (flag("narrow")) this.toggleAttribute("data-narrow", screen !== "phone");
    return html`<snugboard-frame screen=${screen} nav-label="Pages">
      ${flag("header") ? html`<div slot="header"><button id="header-button" type="button">Header</button></div>` : null}
      ${
        flag("nav")
          ? html`<ul slot="nav">
              <li><a id="nav-one" href="#one">One</a></li>
              <li><a id="nav-two" href="#two">Two</a></li>
            </ul>`
          : null
      }
      <h1>Layout test</h1>
      <snugboard-grid role="list" style=${box === null ? "" : `width:${box}px`}>
        ${Array.from({ length: tiles }, (_, index) => html`<div role="listitem" data-span=${spans.includes(index) ? "2" : "1"}><div class="tile"><button id=${`tile-${index}`} type="button">Tile ${index}</button></div></div>`)}
      </snugboard-grid>
    </snugboard-frame>`;
  }
}
customElements.define("layout-test-host", LayoutHost);

const host = document.createElement("layout-test-host") as LayoutHost;
document.body.appendChild(host);
window.__layout = { host, controller: host.controller, stats };
