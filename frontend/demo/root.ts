// The first view of the demo page: one room tile per area, grouped by floor, driven by the live
// demo source. Like the real panel, this root is the only element that includes the theme styles;
// the tiles inside inherit the theme. Every name comes from the house and is hostile input: it goes
// in through Lit text bindings only, never as markup.
import { css, html, LitElement, type TemplateResult } from "lit";
import type { DeliberateDialog } from "../src/cards/base/deliberate-dialog.ts";
import { noticeStyles, renderNotice } from "../src/cards/base/notice.ts";
import type { HistoryDialog } from "../src/cards/history/history-dialog.ts";
import { HISTORY_EVENT, type HistoryDetail, historyDetail } from "../src/cards/history-event.ts";
import { loadFailureStyles, renderLoadFailure } from "../src/cards/load-failure.ts";
import { NAVIGATE_EVENT, navigateDetail } from "../src/cards/navigate.ts";
import "../src/cards/room-tile.ts";
import { baseStyles, focusStyles, themeStyles } from "../src/design/styles.ts";
import type { Area, Floor, HomeSnapshot, HomeSource } from "../src/home/types.ts";
import "../src/layout/frame.ts";
import "../src/layout/grid.ts";
import { ScreenController } from "../src/layout/screen-controller.ts";
import {
  DEMO_HOUSES,
  DEMO_LANGUAGES,
  DEMO_NETWORKS,
  DEMO_SCREENS,
  DEMO_THEMES,
  DEMO_VIEWS,
} from "./params.ts";
import { type DemoStrings, demoStrings } from "./strings.ts";
import type { DemoParams } from "./types.ts";

/**
 * The build lists the files that the cards import, separated by commas (`scripts/build.mjs` fills this in). A browser only
 * finds a file when the file that imports it has arrived, so on a slow line the cards would take one
 * round trip per level. Asking for all of them at once takes one round trip.
 */
declare const __SB_CARD_FILES__: string | undefined;
function preloadCardFiles(): void {
  if (typeof __SB_CARD_FILES__ === "undefined" || __SB_CARD_FILES__ === "") return;
  for (const name of __SB_CARD_FILES__.split(",")) {
    // Importing a file only fetches and reads it; the cards import it the same way afterwards.
    // The name comes from our own build, never from the house.
    void import(new URL(name, import.meta.url).href).catch(() => undefined);
  }
}

/** Rooms shown as loading bars while the first data has not arrived. */
const PLACEHOLDER_TILES = 6;

interface FloorGroup {
  readonly key: string;
  readonly name: string;
  readonly areas: readonly [string, Area][];
}

/** Floors by level, then the rooms that sit on no known floor. */
export function groupByFloor(home: HomeSnapshot, otherName: string): FloorGroup[] {
  const known = new Map<string, [string, Area][]>();
  const other: [string, Area][] = [];
  home.areas.forEach((area, id) => {
    const floorId = area.floorId;
    if (floorId === null || !home.floors.has(floorId)) {
      other.push([id, area]);
      return;
    }
    const list = known.get(floorId);
    if (list) list.push([id, area]);
    else known.set(floorId, [[id, area]]);
  });
  const floors: [string, Floor][] = [];
  home.floors.forEach((floor, id) => {
    if (known.has(id)) floors.push([id, floor]);
  });
  // A floor without a level goes after the ones that have one. The sort is stable.
  const levelOf = (floor: Floor) => floor.level ?? Number.POSITIVE_INFINITY;
  floors.sort((a, b) => {
    const diff = levelOf(a[1]) - levelOf(b[1]);
    return Number.isNaN(diff) ? 0 : diff;
  });
  const groups: FloorGroup[] = floors.map(([id, floor]) => ({
    key: id,
    name: floor.name,
    areas: known.get(id) ?? [],
  }));
  if (other.length > 0) groups.push({ key: "", name: otherName, areas: other });
  return groups;
}

/** The element that has the focus now, also inside shadow roots. For giving the focus back. */
function deepActiveElement(): HTMLElement | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active instanceof HTMLElement ? active : null;
}

export class DemoRoot extends LitElement {
  static override properties = {
    theme: { attribute: "data-theme", reflect: true },
    params: { attribute: false },
    source: { attribute: false },
    home: { attribute: false },
    room: { state: true },
    dialog: { state: true },
    cardCode: { state: true },
    failedHistory: { state: true },
    waitingForHistory: { state: true },
  };

  declare theme: string;
  declare params: DemoParams | undefined;
  declare source: HomeSource | undefined;
  declare home: HomeSnapshot | undefined;
  /** The room page that is open: an area id from the address. It is data, never trusted. */
  declare room: string | null;
  /** The one confirmation dialog of the page, given to the cards. */
  declare dialog: DeliberateDialog | null;
  /** The code of the cards is a separate file, loaded when the view needs it. */
  declare cardCode: "idle" | "loading" | "ready" | "failed";
  /** The history event whose dialog file did not arrive, kept for "Try again". */
  declare failedHistory: { detail: HistoryDetail; from: HTMLElement | null } | null;
  /** The file of the history dialog is on its way after a tap: the page says so at once. */
  declare waitingForHistory: boolean;
  private historyFileHere = false;

  /** Where the page goes when a choice changes. `mountDemo` sets it. */
  navigate: (search: string) => void = () => undefined;
  /** Puts the open room in the address (a new history entry). `mountDemo` sets it. */
  pushRoom: (room: string | null) => void = () => undefined;
  /** What gets the focus after the next draw: the room heading, or the tile of a room. */
  private focusNext: { readonly heading: true } | { readonly tile: string } | null = null;

  /** The screen type of this page: the width of the page, or the choice in the address. */
  private readonly screen = new ScreenController(this, { persist: false });

  /** What the tiles see: calls pass through, and listeners can watch them. */
  private readonly watched: HomeSource = {
    // floor-ok: subscribe is our own HomeSource method, not the browser one
    subscribe: (listener) => this.source?.subscribe(listener) ?? (() => undefined),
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
    this.theme = "black";
    this.room = null;
    this.dialog = null;
    this.cardCode = "idle";
    this.failedHistory = null;
    this.waitingForHistory = false;
    this.addEventListener(HISTORY_EVENT, (event) => {
      const detail = historyDetail(event);
      if (detail !== null) void this.openHistory(detail, deepActiveElement());
    });
    this.addEventListener(NAVIGATE_EVENT, (event) => {
      const detail = navigateDetail(event);
      if (detail !== null) this.openRoom(detail.areaId);
    });
  }

  /** Fetches the code of the cards. Called again by "Try again". */
  private loadCards(): void {
    this.cardCode = "loading";
    preloadCardFiles();
    import("./cards-view.ts").then(
      () => {
        this.cardCode = "ready";
      },
      () => {
        this.cardCode = "failed";
      },
    );
  }

  /** The history dialog is a file of its own, fetched at the first history event. */
  private async openHistory(detail: HistoryDetail, from: HTMLElement | null): Promise<void> {
    // The first tap fetches the file of the dialog. On a slow line that takes seconds, and a tap
    // that shows nothing looks broken, so the page shows a busy state in the next frame.
    if (!this.historyFileHere) this.waitingForHistory = true;
    this.failedHistory = null;
    try {
      await import("../src/cards/history/history-dialog.ts");
      this.historyFileHere = true;
    } catch {
      this.failedHistory = { detail, from };
      return;
    } finally {
      this.waitingForHistory = false;
    }
    this.shadowRoot
      ?.querySelector<HistoryDialog>("snugboard-history-dialog")
      ?.open(detail.entityId, from);
  }

  protected override willUpdate(): void {
    if (this.params?.view === "cards" && this.cardCode === "idle") this.loadCards();
    // The address is the choice. The demo does not store it.
    this.screen.setChoice(this.params?.screen ?? "auto");
  }

  static override styles = [
    themeStyles,
    baseStyles,
    focusStyles,
    loadFailureStyles,
    noticeStyles,
    css`
      .history-wait {
        position: fixed;
        left: var(--sb-space-4);
        right: var(--sb-space-4);
        bottom: var(--sb-space-4);
        z-index: 1;
        padding: var(--sb-space-3) var(--sb-space-4);
        background: var(--sb-surface-control);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
      }
      :host {
        background: var(--sb-surface-page);
        color: var(--sb-text-primary);
        display: flex;
        flex-direction: column;
        min-height: 100vh;
      }
      snugboard-frame {
        flex: 1 0 auto;
      }
      h1 {
        margin: 0 0 var(--sb-space-4);
        font-size: var(--sb-font-size-page-title);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
      }
      h2 {
        margin: var(--sb-space-6) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
        color: var(--sb-text-secondary);
        overflow-wrap: anywhere;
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
      .back {
        display: inline-block;
        min-height: var(--sb-height-control);
        margin-top: var(--sb-space-4);
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-size: var(--sb-font-size-body);
        cursor: pointer;
      }
      .room-title {
        margin: var(--sb-space-4) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-page-title);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
        text-transform: none;
        color: var(--sb-text-primary);
        overflow-wrap: anywhere;
      }
    `,
  ];

  private openRoom(areaId: string): void {
    this.room = areaId;
    this.focusNext = { heading: true };
    this.pushRoom(areaId);
  }

  private closeRoom(): void {
    const was = this.room;
    this.room = null;
    this.focusNext = was === null ? null : { tile: was };
    this.pushRoom(null);
  }

  /** The browser's back and forward buttons: the address already changed, so only draw. */
  showRoom(room: string | null): void {
    if (room === null) {
      const was = this.room;
      this.room = null;
      this.focusNext = was === null ? null : { tile: was };
    } else {
      this.room = room;
      this.focusNext = { heading: true };
    }
  }

  protected override firstUpdated(): void {
    // The cards need the dialog that the root draws, so they draw again once it is there.
    this.dialog =
      this.shadowRoot?.querySelector<DeliberateDialog>("snugboard-deliberate-dialog") ?? null;
  }

  protected override updated(): void {
    const next = this.focusNext;
    if (next === null) return;
    if ("heading" in next) {
      const heading = this.shadowRoot?.querySelector<HTMLElement>(".room-title");
      if (!heading) return;
      this.focusNext = null;
      heading.focus();
      return;
    }
    const tiles = Array.from(this.shadowRoot?.querySelectorAll("snugboard-room-tile") ?? []);
    const tile = tiles.find((candidate) => (candidate as { areaId?: string }).areaId === next.tile);
    if (!tile) return;
    this.focusNext = null;
    void (tile as { updateComplete?: Promise<unknown> }).updateComplete?.then(() => {
      tile.shadowRoot?.querySelector<HTMLElement>(".main")?.focus();
    });
  }

  private change(key: keyof DemoParams, value: string): void {
    const params = this.params;
    if (!params) return;
    const next = new URLSearchParams();
    for (const name of ["house", "network", "theme", "lang", "view", "screen"] as const) {
      next.set(name, name === key ? value : params[name]);
    }
    if (this.room !== null) next.set("room", this.room);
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

  private roomTile(areaId: string): TemplateResult {
    return html`<div role="listitem">
      <snugboard-room-tile
        .home=${this.home}
        .source=${this.watched}
        area-id=${areaId}
        language=${this.params?.lang ?? "en"}
        ?compact=${this.screen.screen === "phone"}
      ></snugboard-room-tile>
    </div>`;
  }

  private tiles(t: DemoStrings): TemplateResult {
    const home = this.home;
    if (home === undefined || home.freshness === "loading") {
      // No rooms are known yet: loading bars, so the page shows that it waits.
      const bars = Array.from({ length: PLACEHOLDER_TILES }, () => this.roomTile(""));
      return html`<snugboard-grid role="list">${bars}</snugboard-grid>`;
    }
    if (home.areas.size === 0)
      return html`<snugboard-grid role="list">${this.roomTile("")}</snugboard-grid>`;
    return html`${groupByFloor(home, t.otherFloor).map(
      (group) => html`<section>
        <h2 dir="auto">${group.name}</h2>
        <snugboard-grid role="list">${group.areas.map(([id]) => this.roomTile(id))}</snugboard-grid>
      </section>`,
    )}`;
  }

  private roomPage(t: DemoStrings): TemplateResult {
    const home = this.home;
    const id = this.room ?? "";
    const loading = home === undefined || home.freshness === "loading";
    // The id came from the address. Only the name found in the snapshot is shown, as text.
    const area = home?.areas.get(id);
    const title = loading ? t.roomLoading : area ? area.name : t.roomNotFound;
    return html`<section>
      <button type="button" class="back" @click=${() => this.closeRoom()}>${t.back}</button>
      <h2 class="room-title" tabindex="-1" dir="auto">${title}</h2>
      <p>${t.roomPlaceholder}</p>
    </section>`;
  }

  private cards(): TemplateResult {
    if (this.cardCode === "failed") {
      return renderLoadFailure(this.params?.lang ?? "en", () => this.loadCards());
    }
    if (this.cardCode !== "ready") {
      return html`<p>${renderNotice("loading", this.params?.lang ?? "en")}</p>`;
    }
    return html`<snugboard-demo-cards
      .home=${this.home}
      .source=${this.watched}
      .dialog=${this.dialog}
      language=${this.params?.lang ?? "en"}
    ></snugboard-demo-cards>`;
  }

  private historyFailure(): TemplateResult {
    const failed = this.failedHistory;
    return renderLoadFailure(this.params?.lang ?? "en", () => {
      if (failed) void this.openHistory(failed.detail, failed.from);
    });
  }

  protected override render(): TemplateResult {
    const t = demoStrings(this.params?.lang ?? "en");
    const language = this.params?.lang ?? "en";
    const page =
      this.room !== null
        ? this.roomPage(t)
        : this.params?.view === "cards"
          ? this.cards()
          : this.tiles(t);
    return html`<snugboard-frame screen=${this.screen.screen}>
        <div slot="header">
          <h1>${t.title}</h1>
          ${this.bar(t)}
        </div>
        ${page}
        ${this.failedHistory === null ? "" : this.historyFailure()}
        ${
          this.waitingForHistory
            ? html`<div class="history-wait" role="status">${renderNotice("loading", language)}</div>`
            : ""
        }
      </snugboard-frame>
      <snugboard-deliberate-dialog
        .home=${this.home}
        .source=${this.watched}
        language=${language}
      ></snugboard-deliberate-dialog>
      <snugboard-history-dialog
        .home=${this.home}
        .source=${this.watched}
        language=${language}
      ></snugboard-history-dialog>`;
  }
}

if (!customElements.get("snugboard-demo-root")) {
  customElements.define("snugboard-demo-root", DemoRoot);
}
