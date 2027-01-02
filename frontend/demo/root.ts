// The page of the demo: the same shell as the real panel (src/app/shell.ts), with a demo source, a bar
// with choices on top, and the address of the page in the query. Every name comes from the house and
// is hostile input: it goes in through Lit text bindings only, never as markup.
import { css, html, type PropertyValues, type TemplateResult } from "lit";
import type { Address } from "../src/app/address.ts";
import { loadPart, type PartResult } from "../src/app/load-part.ts";
import { Shell } from "../src/app/shell.ts";
import { renderNotice } from "../src/cards/base/notice.ts";
import { needCardParts } from "../src/cards/card-parts.ts";
import { renderLoadFailure } from "../src/cards/load-failure.ts";
import type { HomeSource } from "../src/home/types.ts";
import { loadWords, worst } from "../src/i18n/words.ts";
import { ScreenController } from "../src/layout/screen-controller.ts";
import {
  addressQuery,
  choicesQuery,
  DEMO_HOUSES,
  DEMO_LANGUAGES,
  DEMO_NETWORKS,
  DEMO_SCREENS,
  DEMO_THEMES,
  DEMO_VIEWS,
} from "./params.ts";
import { type DemoStrings, demoStrings } from "./strings.ts";
import type { DemoParams } from "./types.ts";

/** The files of the Cards view, filled in by the build, to ask for all of them at once (see preload.ts). */
declare const __SB_CARD_FILES__: string | undefined;
function preloadCardFiles(): void {
  if (typeof __SB_CARD_FILES__ === "undefined" || __SB_CARD_FILES__ === "") return;
  for (const name of __SB_CARD_FILES__.split(",")) {
    // The name comes from our own build, never from the house.
    void import(new URL(name, import.meta.url).href).catch(() => undefined);
  }
}

const importCards = () => import("./cards-view.ts");

export class DemoRoot extends Shell {
  static override properties = {
    params: { attribute: false },
    source: { attribute: false },
    cardsView: { state: true },
  };

  declare params: DemoParams | undefined;
  declare source: HomeSource | undefined;
  /** The view with every card is a file of its own, on top of the files of the pages. */
  declare private cardsView: "idle" | "loading" | PartResult;

  /** Where the page goes when a choice changes. `mountDemo` sets it. */
  navigate: (search: string) => void = () => undefined;
  /** Puts the open page in the address (a new history entry). `mountDemo` sets it. */
  pushAddress: (address: Address) => void = () => undefined;

  /** The screen type of this page: the width of the page, or the choice in the address. */
  protected readonly screen = new ScreenController(this, { persist: false });

  /** What the tiles see: calls pass through, and listeners can watch them. */
  private readonly watched: HomeSource = {
    // floor-ok: subscribe is our own HomeSource method, not the browser one
    subscribe: (listener) => this.source?.subscribe(listener) ?? (() => undefined),
    settings: {
      send: (command, data) =>
        this.source?.settings?.send(command, data) ?? Promise.reject(new Error("no source")),
      // floor-ok: use is our own HomeSource method, not the browser one
      use: (answer) => this.source?.settings?.use(answer),
    },
    // floor-ok: energy is our own HomeSource method, not the browser one
    energy: () => this.source?.energy?.() ?? Promise.reject(new Error("no source")),
    call: (action) => {
      this.dispatchEvent(
        new CustomEvent("demo-call", { detail: action, bubbles: true, composed: true }),
      );
      return this.source ? this.source.call(action) : Promise.reject(new Error("no source"));
    },
    // floor-ok: connection is our own HomeSource method, not the browser one
    connection: () => this.source?.connection() ?? "offline",
    // floor-ok: freshness is our own HomeSource method, not the browser one
    freshness: () => this.source?.freshness() ?? "loading",
    // floor-ok: serverNow is our own HomeSource method, not the browser one
    serverNow: () => this.source?.serverNow() ?? null,
    history: (request) =>
      this.source ? this.source.history(request) : Promise.reject(new Error("no source")),
  };

  constructor() {
    super();
    this.cardsView = "idle";
    // There is no Home Assistant behind this page, so its own pages are not there.
    this.addEventListener(
      "click",
      (event) => {
        const link = event.composedPath().find((one) => one instanceof HTMLAnchorElement);
        // A file that is saved here is no page.
        if (link === undefined || link.hasAttribute("download")) return;
        event.preventDefault();
        this.dispatchEvent(new CustomEvent("demo-link", { detail: link.getAttribute("href") }));
      },
      true,
    );
  }

  protected override sourceNow(): HomeSource {
    return this.watched;
  }

  protected override profileLanguage(): unknown {
    return this.params?.lang;
  }

  protected override writeAddress(address: Address): void {
    this.pushAddress(address);
  }

  private get showsCards(): boolean {
    return this.params?.view === "cards" && this.address.page === "home";
  }

  /** The view with every card has no rooms to change. */
  protected override canEdit(): boolean {
    return !this.showsCards && super.canEdit();
  }

  private loadCards(): void {
    this.cardsView = "loading";
    preloadCardFiles();
    // Lamps come first in this view. The other cards ask for their file when they are drawn, as on
    // every page, and what is left comes in an idle moment.
    needCardParts(["lamps"]);
    void Promise.all([
      loadPart(importCards, (part) => {
        const ours = typeof part.DemoCards === "function";
        if (ours) part.hearHistory(this);
        return ours;
      }),
      loadWords("pages", this.languageNow()),
    ]).then((states) => {
      this.cardsView = worst(states);
      this.waitForCards();
    });
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (this.showsCards && this.cardsView === "idle") this.loadCards();
    // The address is the choice. The demo does not store it.
    if (changed.has("params")) this.screen.setChoice(this.params?.screen ?? "auto");
  }

  static override styles = [
    ...Shell.styles,
    css`
      .demo-name {
        margin: 0 0 var(--sb-space-3);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-body);
      }
      .bar {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(calc(var(--sb-height-tile-tablet) * 1.2), 1fr));
        grid-gap: var(--sb-space-3);
      }
      .field label {
        display: block;
        margin-bottom: var(--sb-space-1);
        font-size: var(--sb-font-size-meta);
        color: var(--sb-text-secondary);
      }
      select {
        width: 100%;
        min-height: var(--sb-height-control);
        padding: 0 var(--sb-space-3);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-size: var(--sb-font-size-body);
      }
    `,
  ];

  private change(key: keyof DemoParams, value: string): void {
    const params = this.params;
    if (!params) return;
    const next = choicesQuery(params);
    next.set(key, value);
    addressQuery(next, this.address);
    this.navigate(`?${next.toString()}`);
  }

  private field(
    id: string,
    label: string,
    key: keyof DemoParams,
    values: readonly string[],
    names: Readonly<Record<string, string>>,
  ): TemplateResult {
    const current = this.params?.[key];
    return html`<div class="field">
      <label for=${id}>${label}</label>
      <select
        id=${id}
        @change=${(event: Event) => this.change(key, (event.target as HTMLSelectElement).value)}
      >
        ${values.map(
          (value) =>
            html`<option value=${value} ?selected=${value === current}>${names[value]}</option>`,
        )}
      </select>
    </div>`;
  }

  private bar(t: DemoStrings): TemplateResult {
    return html`<form class="bar" aria-label=${t.settings} @submit=${(e: Event) => e.preventDefault()}>
      ${this.field("house", t.house, "house", DEMO_HOUSES, t.houses)}
      ${this.field("network", t.network, "network", DEMO_NETWORKS, t.networks)}
      ${this.field("theme", t.theme, "theme", DEMO_THEMES, t.themes)}
      ${this.field("lang", t.language, "lang", DEMO_LANGUAGES, t.languages)}
      ${this.field("view", t.view, "view", DEMO_VIEWS, t.views)}
      ${this.field("screen", t.screen, "screen", DEMO_SCREENS, t.screens)}
    </form>`;
  }

  protected override renderHeader(): TemplateResult {
    const t = demoStrings(this.languageNow());
    return html`<div slot="header">
      <p class="demo-name">${t.title}</p>
      ${this.bar(t)}
    </div>`;
  }

  protected override renderPage(): TemplateResult {
    if (!this.showsCards) return super.renderPage();
    const language = this.languageNow();
    if (this.cardsView === "broken") return renderLoadFailure(language, null);
    if (this.cardsView === "failed") return renderLoadFailure(language, () => this.loadCards());
    if (this.cardsView !== "ready") return html`<p>${renderNotice("loading", language)}</p>`;
    return this.withCards(
      () => html`<snugboard-demo-cards
        .home=${this.home}
        .source=${this.watched}
        .dialog=${this.dialog}
        language=${language}
      ></snugboard-demo-cards>`,
    );
  }
}

if (!customElements.get("snugboard-demo-root")) {
  customElements.define("snugboard-demo-root", DemoRoot);
}
