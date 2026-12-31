// The entry of the card base preview page (sub-phase 1.3): a stand-in for the panel root with the
// theme, one shared deliberate dialog, a card stand-in that opens it, the five shared notices,
// names, and pictures through localUrl. The data comes from the demo source of the default house,
// so a confirmation is judged by the real shared rules. Never part of the product.
import "../../words.ts";
import { css, html, LitElement, nothing } from "lit";
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { createDemoSource } from "../../../demo/source.ts";
import type { ActionOutcome } from "../../../src/cards/base/action.ts";
import type {
  DeliberateDialog,
  DeliberateOpen,
  DeliberateOrigin,
  DeliberateResult,
} from "../../../src/cards/base/deliberate-dialog.ts";
import { startAction } from "../../../src/cards/base/start-action.ts";
import "../../../src/cards/base/deliberate-dialog.ts";
import { NOTICES, noticeStyles, renderNotice } from "../../../src/cards/base/notice.ts";
import { nameStyles, renderName } from "../../../src/cards/base/text.ts";
import { localUrl } from "../../../src/cards/base/url.ts";
import { baseStyles, focusStyles, themeStyles } from "../../../src/design/styles.ts";
import { systemClock } from "../../../src/home/ha/clock.ts";
import type { ActionRequest, HomeSnapshot, HomeSource } from "../../../src/home/types.ts";

export interface CardsApi {
  /** Every call that reached the source, with the confirmation it carried. */
  calls: ActionRequest[];
  /** What the last `open` or `start` gave. */
  results: (DeliberateResult | ActionOutcome | "cancelled")[];
  open(request: DeliberateOpen, origin?: DeliberateOrigin): void;
  start(request: ActionRequest, origin?: DeliberateOrigin): void;
  /** The snapshot now. */
  home(): HomeSnapshot | undefined;
  /** Stops the live feed of the source, so that a test decides what the page sees. */
  freeze(): void;
  /** Gives the page another snapshot, made from the one it has. */
  change(make: (home: HomeSnapshot) => HomeSnapshot): void;
  /** Makes `freshness()` of the source say "stale" while the snapshots still say "live". */
  late(on: boolean): void;
  /** Sets the pictures to try. */
  pictures(urls: unknown[]): void;
  /** Sets the names to show. */
  names(names: unknown[]): void;
}

declare global {
  interface Window {
    __cards: CardsApi;
  }
}

const calls: ActionRequest[] = [];
/** A device that slept: the source finds its data old before any snapshot says so. */
let late = false;
const demo = createDemoSource(createDefaultHouse(), "normal", systemClock);
const source: HomeSource = {
  subscribe: (fn) => demo.subscribe(fn),
  call: (action) => {
    calls.push(action);
    return demo.call(action);
  },
  connection: () => demo.connection(),
  freshness: () => (late ? "stale" : demo.freshness()),
  serverNow: () => demo.serverNow(),
  history: (request) => demo.history(request),
};

class CardsPreview extends LitElement {
  static override properties = {
    theme: { attribute: "data-theme", reflect: true },
    language: {},
    home: { attribute: false },
    pictureList: { attribute: false },
    nameList: { attribute: false },
  };
  declare theme: string;
  declare language: string;
  declare home: HomeSnapshot | undefined;
  declare pictureList: unknown[];
  declare nameList: unknown[];
  private unsubscribe: (() => void) | undefined;

  constructor() {
    super();
    this.theme = "black";
    this.language = "en";
    this.pictureList = [];
    this.nameList = [];
  }

  static override styles = [
    themeStyles,
    baseStyles,
    focusStyles,
    nameStyles,
    noticeStyles,
    css`
      :host {
        background: var(--sb-surface-page);
        padding: var(--sb-space-4);
        min-height: 100vh;
      }
      button.card {
        min-height: var(--sb-height-control);
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-card);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
      }
      ul {
        margin: var(--sb-space-3) 0;
        padding: 0;
        list-style: none;
      }
      li {
        margin: var(--sb-space-2) 0;
      }
      img {
        width: var(--sb-height-row);
        height: var(--sb-height-row);
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    this.unsubscribe = source.subscribe((home) => {
      this.home = home;
    });
  }

  freeze(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  private dialog(): DeliberateDialog | null {
    return this.renderRoot.querySelector("snugboard-deliberate-dialog");
  }

  open(request: DeliberateOpen, origin: DeliberateOrigin = {}): void {
    const dialog = this.dialog();
    if (dialog === null) return;
    void dialog.open(request, origin).then((result) => window.__cards.results.push(result));
  }

  start(request: ActionRequest, origin: DeliberateOrigin = {}): void {
    void startAction({ source, home: this.home, dialog: this.dialog() }, request, origin).then(
      (result) => window.__cards.results.push(result),
    );
  }

  protected override render() {
    return html`
      <h1 class="sb-name" style="position:absolute;left:-9999px">Cards preview</h1>
      <button class="card" id="trigger" type="button" @click=${() => this.open({ entityId: "lock.front_door", service: "unlock" })}>
        Front door
      </button>
      <snugboard-deliberate-dialog
        .home=${this.home}
        .source=${source}
        language=${this.language}
      ></snugboard-deliberate-dialog>
      <ul id="notices">
        ${NOTICES.map((notice) => html`<li data-row=${notice}>${renderNotice(notice, this.language)}</li>`)}
      </ul>
      <ul id="names">
        ${this.nameList.map((name) => html`<li>${renderName(name, "Fallback")}</li>`)}
      </ul>
      <ul id="pictures">
        ${this.pictureList.map(
          (url, index) =>
            html`<li data-picture=${index}><img src=${localUrl(url) ?? nothing} alt="" referrerpolicy="no-referrer" /></li>`,
        )}
      </ul>
    `;
  }
}
customElements.define("snugboard-cards-preview", CardsPreview);

window.__cards = {
  calls,
  results: [],
  open: (request, origin) => preview().open(request, origin),
  start: (request, origin) => preview().start(request, origin),
  home: () => preview().home,
  freeze: () => preview().freeze(),
  change: (make) => {
    const root = preview();
    if (root.home) root.home = make(root.home);
  },
  late: (on) => {
    late = on;
  },
  pictures: (urls) => {
    preview().pictureList = urls;
  },
  names: (names) => {
    preview().nameList = names;
  },
};

function preview(): CardsPreview {
  return document.querySelector("snugboard-cards-preview") as CardsPreview;
}
