// The entry of the design preview page: a stand-in for the panel root. Like the real panel it is
// the only element that includes the theme styles; the tiles inside never do.
import { css, html, LitElement } from "lit";
import {
  NAVIGATE_EVENT,
  type NavigateDetail,
  navigateDetail,
} from "../../../src/cards/navigate.ts";
import "../../../src/cards/room-tile.ts";
import { baseStyles, themeStyles } from "../../../src/design/styles.ts";
import type { ActionRequest, HomeSource } from "../../../src/home/types.ts";
import { scenes } from "./preview-data.ts";

declare global {
  interface Window {
    __calls: ActionRequest[];
    __tile: (scene: string) => HTMLElement | null;
    __navigations: NavigateDetail[];
  }
}
window.__calls = [];
window.__navigations = [];
// A tap on a tile asks the page to open the room. The preview only records what was asked.
document.addEventListener(NAVIGATE_EVENT, (event) => {
  const detail = navigateDetail(event);
  if (detail) window.__navigations.push(detail);
});

const source = {
  subscribe: () => () => undefined,
  call: (action: ActionRequest) => {
    window.__calls.push(action);
    return Promise.resolve();
  },
  connection: () => "connected" as const,
  freshness: () => "live" as const,
  serverNow: () => Date.now(),
  history: () => Promise.reject(new Error("no history in the preview")),
} satisfies HomeSource;

class PreviewRoot extends LitElement {
  static override properties = {
    theme: { attribute: "data-theme", reflect: true },
    compact: { type: Boolean },
    language: {},
  };
  declare theme: string;
  declare compact: boolean;
  declare language: string;

  constructor() {
    super();
    this.theme = "black";
    this.compact = false;
    this.language = "en";
  }

  static override styles = [
    themeStyles,
    baseStyles,
    css`
      :host {
        background: var(--sb-surface-page);
        padding: var(--sb-space-4);
        min-height: 100vh;
      }
      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(calc(var(--sb-height-tile-tablet) * 1.5), 1fr));
        grid-gap: var(--sb-space-3);
      }
    `,
  ];

  protected override render() {
    return html`<div class="grid">
      ${scenes().map(
        (scene) => html`<snugboard-room-tile
          data-scene=${scene.id}
          .home=${scene.home}
          .source=${source}
          area-id=${scene.areaId}
          language=${this.language}
          ?compact=${this.compact}
        ></snugboard-room-tile>`,
      )}
    </div>`;
  }
}
customElements.define("snugboard-preview-root", PreviewRoot);

// The tiles live in the shadow root of the root element. Tests reach them through this.
window.__tile = (scene) =>
  document
    .querySelector("snugboard-preview-root")
    ?.shadowRoot?.querySelector(`snugboard-room-tile[data-scene="${scene}"]`) ?? null;
