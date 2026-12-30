// What the panel and the demo have in common (contract 1.9, section 1): the frame, the navigation,
// the title, the home page, the pages that are fetched on demand, and the two dialogs. The panel
// and the demo only say where the data and the address come from, so what the demo shows is what the
// panel shows. The root of the page: it alone has the theme styles.
import {
  css,
  html,
  LitElement,
  nothing,
  type PropertyDeclarations,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import type { DeliberateDialog, DeliberateResult } from "../cards/base/deliberate-dialog.ts";
import { noticeOf, noticeStyles, renderNotice } from "../cards/base/notice.ts";
import {
  type CardPart,
  fetchOtherCardParts,
  needCardParts,
  neededCardParts,
  onCardParts,
  partOf,
  preloadCardPartsWith,
  retryCardParts,
  securityPageState,
} from "../cards/card-parts.ts";
import type { HistoryDialog } from "../cards/history/history-dialog.ts";
import { HISTORY_EVENT, type HistoryDetail, historyDetail } from "../cards/history-event.ts";
import { loadFailureStyles, renderLoadFailure } from "../cards/load-failure.ts";
import { NAVIGATE_EVENT, navigateDetail } from "../cards/navigate.ts";
import { modelOf } from "../data/cache.ts";
import { securityItems, securitySummary } from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { dress, PLAIN } from "../design/look.ts";
import { baseStyles, focusStyles, themeStyles } from "../design/styles.ts";
import type { EditHost, Editor, EditView } from "../edit/editor.ts";
import type { HomeSnapshot, HomeSource, SettingsLayer } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language, ShellMessages } from "../i18n/messages.ts";
import { loadWords, worst } from "../i18n/words.ts";
import { type FirstIconName, firstIcon } from "../icons/first.ts";
import "../layout/frame.ts";
import { scrollerOf } from "../layout/frame.ts";
import type { ScreenController } from "../layout/screen-controller.ts";
import { homeStyles, renderHome } from "../pages/home-page.ts";
import { deepActiveElement, KeepPlace } from "../pages/keep-place.ts";
import { type Address, type FixedPage, HOME, roomAddress, sameAddress } from "./address.ts";
import { keepEditor, keptEditor } from "./kept-editor.ts";
import { loadPart, PART_TIMEOUT_MS, type PartResult } from "./load-part.ts";
import { preloadFiles } from "./preload.ts";

/**
 * What stands on the first screen of the climate page besides the thermostats: the fans of the rooms,
 * with their card in another file. Behind more than two thermostats they wait until they are drawn.
 */
function climateItems(model: HomeModel): readonly Item[] {
  const items = Array.from(model.items.values());
  if (items.filter((item) => item.kind === "climate").length > 2) return [];
  return items.filter((item) => item.kind === "fan");
}

// Constants, because `loadPart` shares one import between two calls with the same function.
const importRest = () => import("./rest.ts");
const importDialog = () => import("./dialog.ts");
const importHistory = () => import("./history.ts");
const importEdit = () => import("./edit.ts");

preloadCardPartsWith(preloadFiles);

const isDialog = (part: { DeliberateDialog?: unknown }) =>
  typeof part.DeliberateDialog === "function";

const NAV: readonly {
  readonly page: FixedPage & keyof ShellMessages;
  readonly icon: FirstIconName;
}[] = [
  { page: "home", icon: "home" },
  { page: "lamps", icon: "light" },
  { page: "climate", icon: "temperature" },
  { page: "security", icon: "shield" },
];

type LoadState = "idle" | "loading" | PartResult;

/** How long the pages wait for the cards they show. After that they are drawn with waiting cards. */
const CARDS_WAIT_MS = 1000;

export abstract class Shell extends LitElement {
  static override properties: PropertyDeclarations = {
    theme: {},
    home: { attribute: false },
    address: { attribute: false },
    rest: { state: true },
    failed: { state: true },
    waitingForHistory: { state: true },
    editor: { state: true },
  };

  /** Of the device: for who did not choose one. */
  declare theme: string;
  private dressed: readonly unknown[] = [];
  declare home: HomeSnapshot | undefined;
  /** The page that is open. It came from the address: data, never trusted. */
  declare address: Address;
  /**
   * The one confirmation dialog of the page, given to the cards. Its file comes right after the
   * cards, so that they are there sooner. A tap before that waits for it; without it nothing is
   * sent, and the page says that a part is missing.
   */
  protected readonly dialog: Pick<DeliberateDialog, "open"> = {
    open: (request, origin, onSending) => {
      const element = () =>
        this.shadowRoot?.querySelector<DeliberateDialog>("snugboard-deliberate-dialog");
      const here = this.dialogHere ? element() : null;
      if (here) return here.open(request, origin, onSending);
      return this.loadDialog().then(async (ready): Promise<DeliberateResult> => {
        const late = element();
        if (!ready || !late) return "refused";
        // It takes over what the page gave it (the home, the source) at its first draw.
        await late.updateComplete;
        return origin.signal?.aborted ? "cancelled" : late.open(request, origin, onSending);
      });
    },
  };
  private dialogHere = false;
  /** The cards and every page but the home. */
  declare rest: LoadState;
  /** The language that the rest of the files is for. The first screen has the words of both. */
  private words: Language | null = null;
  /** A file that a person needed did not arrive. `retry` is null when only a reload can help. */
  declare private failed: { readonly retry: (() => void) | null } | null;
  /** The file of the history dialog is on its way after a tap: the page says so at once. */
  declare waitingForHistory: boolean;
  /** Somebody is changing the dashboard (contract 2.3a). */
  declare protected editor: Editor | null;
  /** What had the focus when the editing started: it gets it back. */
  private editedFrom: HTMLElement | null = null;
  private readonly editHost: EditHost = {
    source: () => this.sourceNow(),
    redraw: () => {
      const editor = keptEditor();
      const closed = editor?.phase === "closed";
      if (closed) keepEditor(null);
      this.editor = keptEditor();
      this.requestUpdate();
      if (closed) {
        const back = this.editedFrom;
        this.editedFrom = null;
        // The button was away in the meantime: it is a new one now.
        void this.updateComplete.then(() =>
          (back?.isConnected
            ? back
            : (this.shadowRoot?.querySelector<HTMLElement>(`.${editor.view}`) ??
              this.titleElement())
          )?.focus({ preventScroll: true }),
        );
      }
    },
  };
  private historyFileHere = false;
  /** The rest of the files was asked for without a tap. */
  private ahead = false;
  /** The pages do not wait for their cards any more. */
  private waited = false;
  /** The page whose cards were asked for, so that it happens once per page. */
  private askedFor: Address | null = null;
  private stopParts: (() => void) | null = null;
  /** What gets the focus after the next draw: the title, or the tile of a room. */
  private focusNext: { readonly title: true } | { readonly tile: string } | null = null;

  protected abstract readonly screen: ScreenController;
  protected abstract sourceNow(): HomeSource | undefined;
  protected abstract languageNow(): Language;
  /** Puts a page in the address of the browser, as a new history entry. */
  protected abstract writeAddress(address: Address): void;
  /** What stands above the page. The demo has its choices there. */
  protected renderHeader(): TemplateResult | typeof nothing {
    return nothing;
  }
  /** Shows a way to the menu of Home Assistant. Only the panel has one. */
  protected openMenu: (() => void) | null = null;

  constructor() {
    super();
    this.theme = "black";
    this.address = HOME;
    this.rest = "idle";
    this.failed = null;
    this.waitingForHistory = false;
    this.editor = null;
    new KeepPlace(
      this,
      // The loading bars are tiles without a room.
      'snugboard-room-tile:not([area-id=""])',
      () => this.renderRoot.querySelector<HTMLElement>(".floors"),
      () => {
        if (this.focusNext === null) this.focusTitle();
      },
    );
    this.addEventListener(HISTORY_EVENT, (event) => {
      const detail = historyDetail(event);
      if (detail !== null) void this.openHistory(detail, deepActiveElement());
    });
    this.addEventListener(NAVIGATE_EVENT, (event) => {
      const detail = navigateDetail(event);
      if (detail === null) return;
      this.go(detail.page === "room" ? roomAddress(detail.areaId) : detail);
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // A draft that was made in an element that is gone.
    this.editor = keptEditor();
    this.editor?.attach(this.editHost);
    this.stopParts = onCardParts(() => {
      this.requestUpdate();
      this.loadMore();
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopParts?.();
    this.stopParts = null;
  }

  /** Opens a page because a person asked for it on the page itself. */
  protected go(next: Address): void {
    if (sameAddress(next, this.address)) {
      this.focusNext = { title: true };
      this.requestUpdate();
      return;
    }
    this.writeAddress(next);
    this.show(next);
  }

  /** Opens a page because the address changed: back, forward, or `go`. */
  show(next: Address): void {
    const was = this.address;
    if (sameAddress(next, was)) return;
    this.address = next;
    this.focusNext =
      next.page === "home" && was.page === "room" ? { tile: was.areaId } : { title: true };
  }

  /** Starts to change a layer of the settings. The caller says which one: there is no default. */
  async startEditing(layer: SettingsLayer, view: EditView = "pencil"): Promise<void> {
    if (this.editor !== null) return;
    this.editedFrom = deepActiveElement();
    const language = this.languageNow();
    const state = worst(
      await Promise.all([
        loadPart(importEdit, (part) => typeof part.Editor === "function"),
        loadWords("edit", language),
      ]),
    );
    if (!this.arrived(state, () => void this.startEditing(layer, view))) return;
    const { Editor } = await importEdit();
    if (!this.isConnected || keptEditor() !== null) return;
    const editor = new Editor(layer, this.editHost, view);
    keepEditor(editor);
    void editor.open();
    // The button goes away, and what can be changed comes after the title.
    await this.updateComplete;
    if (this.editedFrom?.isConnected !== true) this.focusTitle();
  }

  /** There is something to change, and a way to save it. */
  protected canEdit(): boolean {
    const rooms = this.home?.areas.size ?? 0;
    // floor-ok: settings is our own HomeSource, not the browser one
    return this.editor === null && rooms > 0 && this.sourceNow()?.settings !== undefined;
  }

  private focusTitle(): void {
    this.titleElement()?.focus({ preventScroll: true });
  }

  private titleElement(): HTMLElement | null | undefined {
    return this.shadowRoot?.querySelector<HTMLElement>(".page-title");
  }

  /** The home as the pages show it: with the draft of whoever is changing it. */
  private shownHome(): HomeSnapshot | undefined {
    const home = this.home;
    return home === undefined || this.editor === null ? home : this.editor.preview(home);
  }

  /** Fetches the cards and the other pages. Called again by "Try again". */
  protected loadRest(): void {
    if (this.rest === "loading" || this.rest === "ready") return;
    this.rest = "loading";
    preloadFiles("rest");
    const language = this.languageNow();
    // It came after we said that it did not: draw the page after all.
    const onLate = () => {
      this.rest = "idle";
      this.loadRest();
    };
    void Promise.all([
      loadPart(importRest, (part) => part.REST === true, PART_TIMEOUT_MS, { onLate }),
      loadWords("pages", language, onLate),
    ]).then((states) => {
      if (this.words !== language) return;
      this.rest = worst(states);
      if (this.rest !== "ready") return;
      this.waitForCards();
      this.loadMore();
    });
  }

  protected waitForCards(): void {
    setTimeout(() => {
      this.waited = true;
      this.requestUpdate();
    }, CARDS_WAIT_MS);
  }

  /**
   * What the open page does not need, after everything that it does need: the confirmation dialog, then
   * the cards of other pages. A failure is said only when somebody needs the file.
   */
  private loadMore(): void {
    if (this.more || this.rest !== "ready" || neededCardParts() === "loading") return;
    this.more = true;
    void loadPart(importDialog, isDialog).then((dialog) => {
      this.dialogHere = dialog === "ready";
      fetchOtherCardParts();
    });
  }
  private more = false;

  /** The parts with the cards of the open page. */
  private askForCards(): void {
    const address = this.address;
    if (this.askedFor === address) return;
    const parts = new Set<CardPart>();
    const { page } = address;
    if (page === "security" || page === "lamps" || page === "climate") parts.add(page);
    if (page !== "lamps") {
      const home = this.home;
      if (home === undefined || home.freshness === "loading") {
        needCardParts(Array.from(parts));
        return;
      }
      const model = modelOf(home);
      const items =
        address.page === "security"
          ? securityItems(model)
          : address.page === "room"
            ? model.rooms.get(address.areaId)?.items
            : address.page === "climate"
              ? climateItems(model)
              : model.unassigned;
      for (const item of items ?? []) {
        const part = partOf(item);
        if (part !== null) parts.add(part);
      }
    }
    this.askedFor = address;
    needCardParts(Array.from(parts));
  }

  /** Whether a file is here. If not, the page says so and offers what can help. */
  private arrived(state: PartResult, retry: () => void): boolean {
    this.failed = state === "ready" ? null : { retry: state === "broken" ? null : retry };
    return state === "ready";
  }

  private async loadDialog(): Promise<boolean> {
    this.dialogHere = this.arrived(await loadPart(importDialog, isDialog), () => {
      void this.loadDialog();
    });
    return this.dialogHere;
  }

  /** The history dialog is a file of its own, fetched at the first history event. */
  private async openHistory(detail: HistoryDetail, from: HTMLElement | null): Promise<void> {
    // The first tap fetches the file of the dialog. On a slow line that takes seconds, and a tap
    // that shows nothing looks broken, so the page shows a busy state in the next frame.
    if (!this.historyFileHere) this.waitingForHistory = true;
    this.failed = null;
    const state = await loadPart(importHistory, (part) => typeof part.HistoryDialog === "function");
    this.waitingForHistory = false;
    if (!this.arrived(state, () => void this.openHistory(detail, from))) return;
    this.historyFileHere = true;
    this.shadowRoot
      ?.querySelector<HistoryDialog>("snugboard-history-dialog")
      ?.open(detail.entityId, from);
  }

  protected override willUpdate(changed: PropertyValues): void {
    const look = [this.shownHome()?.settings?.look ?? PLAIN, this.theme] as const;
    if (look.some((part, index) => part !== this.dressed[index])) dress(this, ...look);
    this.dressed = look;
    const language = this.languageNow();
    if (this.words !== language) {
      // Also when the language changes while a page is open: its words are another file.
      this.words = language;
      this.rest = "idle";
      this.ahead = false;
      if (this.editor !== null) void loadWords("edit", language).then(() => this.requestUpdate());
    }
    if (!this.needsRest()) return;
    // Opening a page is a new reason to try, also when an earlier try failed.
    if (this.rest === "idle" || (this.rest === "failed" && changed.has("address"))) this.loadRest();
    this.askForCards();
  }

  /**
   * The rest of the files, once the home is drawn and the browser has nothing to do: the first tap on a
   * room then opens at once. A failure is not shown here; opening a page tries again.
   */
  private fetchAhead(): void {
    if (this.ahead || this.rest !== "idle") return;
    if (this.home === undefined || this.home.freshness === "loading") return;
    this.ahead = true;
    const start = () => {
      if (!this.isConnected || this.rest !== "idle") return;
      this.loadRest();
    };
    const idle = (window as { requestIdleCallback?: (f: () => void) => number })
      .requestIdleCallback;
    if (idle) idle(start);
    else setTimeout(start, 1000);
  }

  /** The page that is open is made of files that are fetched on demand. */
  protected needsRest(): boolean {
    return this.address.page !== "home" && this.address.page !== "unknown";
  }

  protected override updated(_changed: PropertyValues): void {
    this.fetchAhead();
    const next = this.focusNext;
    if (next === null) return;
    if ("tile" in next) {
      const tiles = Array.from(this.shadowRoot?.querySelectorAll("snugboard-room-tile") ?? []);
      const tile = tiles.find(
        (candidate) => (candidate as { areaId?: string }).areaId === next.tile,
      );
      if (tile) {
        this.focusNext = null;
        void (tile as { updateComplete?: Promise<unknown> }).updateComplete?.then(() => {
          tile.shadowRoot?.querySelector<HTMLElement>(".main")?.focus();
        });
        return;
      }
      // The room is gone, or the rooms have not arrived: the title it is.
    }
    this.focusNext = null;
    scrollerOf(this).scrollTop = 0;
    this.titleElement()?.focus();
  }

  static override styles = [
    themeStyles,
    baseStyles,
    focusStyles,
    loadFailureStyles,
    noticeStyles,
    homeStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        min-height: 100vh;
        background: var(--sb-surface-page);
        color: var(--sb-text-primary);
      }
      snugboard-frame {
        flex: 1 0 auto;
      }
      button {
        font: inherit;
        color: inherit;
        cursor: pointer;
      }
      .history-wait,
      .round,
      .wide {
        background: var(--sb-surface-control);
        border: var(--sb-line-hairline) solid var(--sb-line);
      }
      .history-wait {
        position: fixed;
        left: var(--sb-space-4);
        right: var(--sb-space-4);
        bottom: var(--sb-space-4);
        z-index: 1;
        padding: var(--sb-space-3) var(--sb-space-4);
        border-radius: var(--sb-radius-control);
      }
      .top {
        display: flex;
        align-items: center;
        min-height: var(--sb-height-control);
        padding: var(--sb-space-3) 0 var(--sb-space-2);
      }
      .page-title {
        flex: 1 1 0;
        min-width: 0;
        margin: 0;
        font-size: var(--sb-font-size-page-title);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
        overflow-wrap: anywhere;
      }
      .round {
        flex: none;
        display: flex;
        align-items: center;
        justify-content: center;
        width: var(--sb-height-tap-min);
        height: var(--sb-height-tap-min);
        margin: 0;
        padding: 0;
        border-radius: var(--sb-radius-round);
        --sb-icon-size: var(--sb-icon-size-large);
      }
      .round + * {
        margin-left: var(--sb-space-3);
      }
      .page-notice {
        margin: 0 0 var(--sb-space-3);
      }
      .wide {
        min-height: var(--sb-height-control);
        margin-top: var(--sb-space-3);
        padding: 0 var(--sb-space-4);
        border-radius: var(--sb-radius-control);
        font-size: var(--sb-font-size-body);
      }
      .wide.loose {
        margin-top: var(--sb-space-6);
      }
      .nav-items {
        display: flex;
        flex-wrap: wrap;
        padding: var(--sb-space-1);
      }
      .nav-item {
        position: relative;
        flex: 1 1 calc(var(--sb-height-tap-min) * 1.6);
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        min-height: var(--sb-height-control);
        padding: var(--sb-space-1);
        background: none;
        border: 0;
        border-radius: var(--sb-radius-control);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        --sb-icon-size: var(--sb-icon-size-large);
      }
      .nav-item[aria-current] {
        color: var(--sb-text-primary);
        background: var(--sb-surface-control);
      }
      .nav-sign {
        position: absolute;
        top: var(--sb-space-1);
        left: calc(50% + var(--sb-space-2));
        color: var(--sb-attention);
        --sb-icon-size: var(--sb-icon-size-small);
      }
      .nav-sign[data-state="alarm"] {
        color: var(--sb-alarm);
      }
      /* The bar at the bottom of a tablet and a desktop: a row of 84 px with buttons of 52 px. */
      .nav-items.wide-bar {
        align-items: center;
        justify-content: center;
        min-height: calc(var(--sb-height-control) + var(--sb-space-4) * 2);
        padding: var(--sb-space-1) var(--sb-space-7);
      }
      .wide-bar .nav-item {
        flex: none;
        flex-direction: row;
        margin: 0 var(--sb-space-1);
        padding: 0 var(--sb-space-6);
        font-size: var(--sb-font-size-body);
      }
      .wide-bar .nav-item .word {
        margin-left: var(--sb-space-2);
      }
      .wide-bar .nav-item[aria-current] {
        background: var(--sb-surface-selected);
      }
      .wide-bar .nav-sign {
        position: static;
        margin-left: var(--sb-space-2);
      }
      .unseen {
        position: absolute;
        width: var(--sb-line-hairline);
        height: var(--sb-line-hairline);
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
      }
    `,
  ];

  private navigation(t: ShellMessages): TemplateResult {
    const here = this.address.page;
    // A room, and the things without one, belong to the home.
    const current = here === "room" || here === "loose" ? "home" : here;
    const ready = this.home !== undefined && this.home.freshness !== "loading";
    const state = ready ? securitySummary(modelOf(this.home as HomeSnapshot)).state : "loading";
    const sign = state === "alarm" ? "alarm" : state === "attention" ? "attention" : null;
    const wide = this.screen.screen === "phone" ? "" : "wide-bar";
    return html`<div slot="nav" class="nav-items ${wide}">
      ${NAV.map(
        ({ page, icon }) => html`<button
          type="button"
          class="nav-item"
          data-page=${page}
          aria-current=${page === current ? "page" : nothing}
          @click=${() => this.go({ page })}
        >${firstIcon(icon)}<span class="word">${t[page]}</span>${
          page === "security" && sign !== null
            ? html`<span class="nav-sign" data-state=${sign}>${firstIcon(sign)}<span class="unseen">, ${t.attention}</span></span>`
            : nothing
        }</button>`,
      )}
    </div>`;
  }

  private pageTitle(t: ShellMessages): string {
    const address = this.address;
    if (address.page === "home" && this.editor?.view === "gear") return t.look;
    if (address.page === "unknown") return t.pageNotFound;
    if (address.page !== "room") return t[address.page];
    const home = this.shownHome();
    const words = firstMessagesFor(this.languageNow());
    if (home === undefined || home.freshness === "loading") return words.notice.loading;
    // The id came from the address. Only the name found in the model is shown, as text.
    const room = modelOf(home).rooms.get(address.areaId);
    return room === undefined ? t.roomNotFound : room.name || words.tile.unnamed;
  }

  private top(t: ShellMessages): TemplateResult {
    const inside = this.address.page === "room" || this.address.page === "loose";
    return html`<div class="top">
      ${this.openMenu !== null && !inside ? this.round("menu", t.menu, this.openMenu) : nothing}
      ${inside ? this.round("back", t.back, () => this.go(HOME)) : nothing}
      <h1 class="page-title" tabindex="-1" dir="auto">${this.pageTitle(t)}</h1>
      ${
        this.address.page === "home" && this.canEdit()
          ? [
              this.round("pencil", t.edit, () => this.startEditing("user")),
              this.round("gear", t.look, () => this.startEditing("user", "gear")),
            ]
          : nothing
      }
    </div>`;
  }

  /** A round button next to the title. Its class is the name of its icon. */
  private round(
    icon: "menu" | "back" | EditView,
    label: string,
    act: () => unknown,
  ): TemplateResult {
    return html`<button type="button" class="round ${icon}" aria-label=${label} @click=${act}>${firstIcon(icon)}</button>`;
  }

  /** Once on top, on every page: the data is old or there is no connection. */
  private notice(language: Language): TemplateResult {
    const notice = this.home === undefined ? null : noticeOf({ home: this.home });
    const shown = notice === "offline" || notice === "stale" ? notice : null;
    return html`<div role="status">${
      shown === null ? nothing : html`<p class="page-notice">${renderNotice(shown, language)}</p>`
    }</div>`;
  }

  /** The page itself, without its title. */
  protected renderPage(): TemplateResult {
    const language = this.languageNow();
    const address = this.address;
    const t = firstMessagesFor(language).shell;
    if (address.page === "home") {
      if (this.editor !== null)
        return html`<snugboard-edit-page
          .home=${this.home}
          .editor=${this.editor}
          .device=${this.screen}
          language=${language}
        ></snugboard-edit-page>`;
      return renderHome({
        home: this.shownHome(),
        source: this.sourceNow(),
        language,
        screen: this.screen.screen,
        go: (next) => this.go(next),
      });
    }
    const home = this.shownHome();
    const known = home !== undefined && home.freshness !== "loading";
    const lost =
      address.page === "unknown" ||
      (address.page === "room" && known && !modelOf(home).rooms.has(address.areaId));
    if (lost) {
      return html`<button type="button" class="wide" @click=${() => this.go(HOME)}>${t.toHome}</button>`;
    }
    return this.withRest(() => {
      const source = this.sourceNow();
      switch (address.page) {
        case "security": {
          // Its file is one of the parts. Without it the message of the parts stands above this.
          const file = securityPageState();
          if (file === "failed" || file === "broken") return html``;
          if (file !== "ready") return html`<p>${renderNotice("loading", language)}</p>`;
          return html`<snugboard-security-page
            .home=${home}
            .source=${source}
            .dialog=${this.dialog}
            .screen=${this.screen.screen}
            language=${language}
          ></snugboard-security-page>`;
        }
        case "lamps":
        case "climate":
          return html`<snugboard-kind-page
            page=${address.page}
            .home=${home}
            .source=${source}
            .dialog=${this.dialog}
            language=${language}
          ></snugboard-kind-page>`;
        default:
          return html`<snugboard-room-page
            .areaId=${address.page === "room" ? address.areaId : null}
            .home=${home}
            .source=${source}
            .dialog=${this.dialog}
            language=${language}
          ></snugboard-room-page>`;
      }
    });
  }

  /** Draws `page` when its files are here, and until then says what is going on. */
  protected withRest(page: () => TemplateResult): TemplateResult {
    const language = this.languageNow();
    if (this.rest === "failed") return renderLoadFailure(language, () => this.loadRest());
    if (this.rest === "broken") return renderLoadFailure(language, null);
    if (this.rest === "ready") return this.withCards(page);
    return html`<p>${renderNotice("loading", language)}</p>`;
  }

  /** Draws `page` with its cards. When they take long it comes without them, and each card waits. */
  protected withCards(page: () => TemplateResult): TemplateResult {
    const language = this.languageNow();
    const cards = neededCardParts();
    if (cards === "loading" && !this.waited)
      return html`<p>${renderNotice("loading", language)}</p>`;
    // Once drawn the page stays: a card that needs another file later waits in its own place.
    this.waited = true;
    const failure =
      cards === "failed" || cards === "broken"
        ? renderLoadFailure(language, cards === "broken" ? null : retryCardParts)
        : nothing;
    return html`${failure}${page()}`;
  }

  protected override render(): TemplateResult {
    const language = this.languageNow();
    const t = firstMessagesFor(language).shell;
    const failed = this.failed;
    return html`<snugboard-frame
        lang=${language}
        screen=${this.screen.screen}
        nav-label=${t.navigation}
        ?bar=${this.editor !== null}
        data-freshness=${this.home?.freshness ?? "loading"}
      >
        ${this.renderHeader()}
        <div>${this.top(t)}${this.notice(language)}${this.renderPage()}</div>
        ${failed === null ? nothing : renderLoadFailure(language, failed.retry)}
        ${
          this.waitingForHistory
            ? html`<div class="history-wait" role="status">${renderNotice("loading", language)}</div>`
            : nothing
        }
        ${
          this.editor === null
            ? this.navigation(t)
            : html`<snugboard-edit-bar
                slot="nav"
                .editor=${this.editor}
                .home=${this.home}
                language=${language}
              ></snugboard-edit-bar>`
        }
      </snugboard-frame>
      <snugboard-deliberate-dialog
        lang=${language}
        .home=${this.home}
        .source=${this.sourceNow()}
        language=${language}
      ></snugboard-deliberate-dialog>
      <snugboard-history-dialog
        lang=${language}
        .home=${this.home}
        .source=${this.sourceNow()}
        language=${language}
      ></snugboard-history-dialog>`;
  }
}
