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
} from "../cards/card-parts.ts";
import { loadFailureStyles, renderLoadFailure } from "../cards/load-failure.ts";
import { NAVIGATE_EVENT, navigateDetail } from "../cards/navigate.ts";
import { modelOf } from "../data/cache.ts";
import { securityItems, securitySummary } from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { dress, PLAIN } from "../design/look.ts";
import { baseStyles, focusStyles, themeStyles } from "../design/styles.ts";
import type { Editor, EditView } from "../edit/editor.ts";
import type { HomeSettings, HomeSnapshot, HomeSource, SettingsPart } from "../home/types.ts";
import { firstMessagesFor, languageOf } from "../i18n/first.ts";
import type { Language, ShellMessages } from "../i18n/messages.ts";
import { loadWords, worst } from "../i18n/words.ts";
import { type FirstIconName, firstIcon } from "../icons/first.ts";
import "../layout/frame.ts";
import { scrollerOf } from "../layout/frame.ts";
import type { ScreenController } from "../layout/screen-controller.ts";
import { homeStyles, isBare, renderHome } from "../pages/home-page.ts";
import { KeepPlace } from "../pages/keep-place.ts";
import { type Address, type FixedPage, HOME, roomAddress, sameAddress } from "./address.ts";
import { keptEditor } from "./kept-editor.ts";
import { loadPart, PART_TIMEOUT_MS, type PartResult } from "./load-part.ts";
import { preloadFiles } from "./preload.ts";
import type { renderRest } from "./rest.ts";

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
const importEdit = () => import("./edit.ts");

preloadCardPartsWith(preloadFiles);

const isDialog = (part: { DeliberateDialog?: unknown }) =>
  typeof part.DeliberateDialog === "function";

const NAV: readonly (readonly [page: FixedPage & keyof ShellMessages, icon: FirstIconName])[] = [
  ["home", "home"],
  ["lamps", "light"],
  ["climate", "temperature"],
  ["media", "music"],
  ["security", "shield"],
  ["energy", "bolt"],
];

/** The pages with a way back. */
const INSIDE = /^(room|loose|remote)$/;

/** The pages of a module. */
const MODULE = /^(media|energy)$/;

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
      const element = () => this.find("snugboard-deliberate-dialog") as DeliberateDialog | null;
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
  private pages: typeof renderRest | null = null;
  /** The language that the rest of the files is for. The first screen has the words of both. */
  private words: Language | null = null;
  /** A file that a person needed did not arrive. `retry` is null when only a reload can help. */
  declare private failed: { readonly retry: (() => void) | null } | null;
  /** The file of the history dialog is on its way after a tap: the page says so at once. */
  declare waitingForHistory: boolean;
  /** Somebody is changing the dashboard (contract 2.3a). */
  declare editor: Editor | null;
  private readonly editHost = {
    page: this,
    source: () => this.sourceNow(),
    redraw: () => {
      this.editor = keptEditor();
      this.requestUpdate();
    },
  };
  /** The rest of the files was asked for without a tap. */
  private ahead = false;
  /** The pages do not wait for their cards any more. */
  private waited = false;
  /** The page whose cards were asked for, so that it happens once per page. */
  private askedFor: Address | null = null;
  /** With the choices of then: what somebody chose to operate has a card of its own (contract 3.3a). */
  private askedWith: HomeSettings | undefined;
  private stopParts: (() => void) | null = null;
  /** What gets the focus after the next draw: the title, or the tile of a room. */
  /** What had the focus before a change. */
  private held: Element | null = null;
  private focusNext: { readonly title: true } | { readonly tile: string } | null = null;

  protected abstract readonly screen: ScreenController;
  abstract sourceNow(): HomeSource | undefined;
  /** The language when the settings name none: of the profile in Home Assistant, or of the demo. */
  protected abstract profileLanguage(): unknown;
  languageNow(): Language {
    return languageOf(this.shownHome()?.settings?.look.language ?? this.profileLanguage());
  }
  /** Puts a page in the address of the browser, as a new history entry. */
  protected abstract writeAddress(address: Address): void;
  /** The tablet at rest (contract 3.3e) hears here that something changed. While it rests, nothing under it is drawn. */
  atRest: (() => boolean) | undefined;
  protected override shouldUpdate(): boolean {
    return !this.atRest?.();
  }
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
      () => this.find(".floors"),
      () => {
        if (this.focusNext === null) this.find(".page-title")?.focus({ preventScroll: true });
      },
    );
    this.addEventListener(NAVIGATE_EVENT, (event) => {
      const detail = navigateDetail(event);
      if (detail === null) return;
      this.go(detail);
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
  go(next: Address): void {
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
      next.page === "home" && was.page === "room" ? { tile: was.id } : { title: true };
  }

  /** Starts to change a layer of the settings. The caller says which one: there is no default. */
  async startEditing(layer: SettingsPart | "all", view: EditView = "pencil"): Promise<void> {
    if (this.editor !== null) return;
    const state = worst(
      await Promise.all([
        loadPart(importEdit, (part) => typeof part.startEditor === "function"),
        loadWords("edit", this.languageNow()),
      ]),
    );
    if (this.arrived(state, () => void this.startEditing(layer, view)))
      void (await importEdit()).startEditor(this.editHost, layer, view, this.address);
  }

  /** There is something to change, and a way to save it. */
  protected canEdit(): boolean {
    const rooms = this.home?.areas.size ?? 0;
    return rooms > 0 && this.canSave();
  }

  private canSave(): boolean {
    // floor-ok: settings is our own HomeSource, not the browser one
    return this.editor === null && this.sourceNow()?.settings !== undefined;
  }

  /** The editor, on the page that it was opened on. Another page is as it will be. */
  private editorHere(): Editor | null {
    const { editor } = this;
    return editor !== null && sameAddress(editor.address, this.address) ? editor : null;
  }

  private find(selector: string): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(selector);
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
      loadPart(
        importRest,
        (part) => {
          this.pages = part.renderRest;
          if (part.REST === true) part.hearHistory(this);
          return part.REST === true;
        },
        PART_TIMEOUT_MS,
        { onLate },
      ),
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
    const { address } = this;
    const settings = this.home?.settings;
    if (this.askedFor === address && this.askedWith === settings) return;
    const parts = new Set<CardPart>();
    const { page } = address;
    // The pages with a file of their own, under their own name.
    if (/^(security|lamps|climate|remote)$/.test(page)) parts.add(page as CardPart);
    const { home } = this;
    if (home === undefined || home.freshness === "loading") {
      needCardParts(parts);
      return;
    }
    if (MODULE.test(page) && !this.isOff(page)) parts.add(page === "media" ? "speakers" : "energy");
    const model = modelOf(home);
    const items =
      page === "security"
        ? securityItems(model)
        : page === "climate"
          ? climateItems(model)
          : page === "loose"
            ? model.unassigned
            : address.page === "room"
              ? [
                  ...(model.rooms.get(address.id)?.items ?? []),
                  // What somebody added to this room, such as a script.
                  ...Array.from(settings?.rooms.get(address.id)?.extra ?? [], (id) =>
                    model.items.get(id),
                  ),
                ]
              : [];
    for (const item of items) {
      const part = item && partOf(item);
      if (part) parts.add(part);
    }
    this.askedFor = address;
    this.askedWith = settings;
    needCardParts(parts);
  }

  /** Whether a file is here. If not, the page says so and offers what can help. */
  arrived(state: PartResult, retry: () => void): boolean {
    this.failed = state === "ready" ? null : { retry: state === "broken" ? null : retry };
    return state === "ready";
  }

  private async loadDialog(): Promise<boolean> {
    this.dialogHere = this.arrived(await loadPart(importDialog, isDialog), () => {
      void this.loadDialog();
    });
    return this.dialogHere;
  }

  protected override willUpdate(changed: PropertyValues): void {
    this.held = this.shadowRoot?.activeElement ?? null;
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
    const { held, focusNext: next } = this;
    if (next === null) {
      // The title and the round buttons stand in another place when Home gets another form.
      if (held?.className && !held.isConnected)
        setTimeout(() =>
          this.find(`.${held.classList[1] ?? "page-title"}`)?.focus({ preventScroll: true }),
        );
      return;
    }
    if ("tile" in next) {
      // Of the rooms here, or of the element that a Home with modules has them in.
      const places = this.shadowRoot?.querySelectorAll<
        HTMLElement & { focusRoom(id: string): boolean }
      >("snugboard-room-tile, snugboard-arrange");
      if (Array.from(places ?? []).some((place) => place.focusRoom(next.tile))) {
        this.focusNext = null;
        return;
      }
      // The room is gone, or the rooms have not arrived: the title it is.
    }
    this.focusNext = null;
    scrollerOf(this).scrollTop = 0;
    this.find(".page-title")?.focus();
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
        margin-top: var(--sb-space-6);
        padding: 0 var(--sb-space-4);
        border-radius: var(--sb-radius-control);
        font-size: var(--sb-font-size-body);
      }
      .nav-items {
        display: flex;
        flex-wrap: wrap;
        padding: var(--sb-space-1);
      }
      .nav-item {
        position: relative;
        flex: 1 1 calc(var(--sb-height-tap-min) * 1.2);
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
      /* The line under the word shows only with the colours of the system, where the ground is gone. */
      .nav-item[aria-current] {
        color: var(--sb-text-primary);
        background: var(--sb-surface-control);
        text-decoration: underline transparent;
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
      .nav-items.broad {
        align-items: center;
        justify-content: center;
        min-height: calc(var(--sb-height-control) + var(--sb-space-4) * 2);
        padding: var(--sb-space-1) var(--sb-space-4);
      }
      .broad .nav-item {
        flex: none;
        flex-direction: row;
        margin: 0 var(--sb-space-1);
        padding: 0 var(--sb-space-3);
        font-size: var(--sb-font-size-body);
      }
      .broad .nav-item .word {
        margin-left: var(--sb-space-2);
      }
      .broad .nav-item[aria-current] {
        background: var(--sb-surface-selected);
      }
      /* Home without a title: its buttons at the ends, and the pages stay in the middle. */
      .bare > span {
        display: flex;
        flex: 1;
      }
      .bare > :last-child {
        justify-content: flex-end;
      }
      .broad .nav-sign {
        position: static;
        margin-left: var(--sb-space-2);
      }
    `,
  ];

  private navigation(t: ShellMessages): TemplateResult {
    const here = this.address.page;
    const out = this.lampsOut() && "lamps";
    // A room, the things without one, and Lamps without a place here belong to the home.
    const current = INSIDE.test(here) || here === out ? "home" : here;
    const ready = this.home !== undefined && this.home.freshness !== "loading";
    const state = ready ? securitySummary(modelOf(this.home as HomeSnapshot)).state : "loading";
    const sign = state === "alarm" || state === "attention" ? state : null;
    const wide = this.columns() > 1 ? "broad" : "";
    const bare = wide !== "" && this.bare();
    return html`<div slot="nav" class="nav-items ${wide} ${bare ? "bare" : ""}">
      ${bare ? html`<span>${this.menu(t)}</span>` : nothing}
      ${NAV.map(([page, icon]) =>
        page === out || this.isOff(page)
          ? nothing
          : html`<button
          type="button"
          class="nav-item"
          data-page=${page}
          aria-current=${page === current ? "page" : nothing}
          @click=${() => this.go({ page })}
        >${firstIcon(icon)}<span class="word">${t[page]}</span>${
          page === "security" && sign !== null
            ? html`<span class="nav-sign" data-state=${sign}>${firstIcon(sign)}<span class="sr-only">, ${t.attention}</span></span>`
            : nothing
        }</button>`,
      )}
      ${bare ? html`<span>${this.tools(t)}</span>` : nothing}
    </div>`;
  }

  /** All six pages are too many for the bar of a phone: then Lamps opens from Home (decision 0059). */
  private lampsOut(): boolean {
    return this.screen.screen === "phone" && !NAV.some(([page]) => this.isOff(page));
  }

  private pageTitle(t: ShellMessages): string {
    const address = this.address;
    const own = this.editorHere()?.title(this.languageNow());
    if (own) return own;
    if (address.page === "unknown" || this.known() === false)
      return address.page === "room" ? t.roomNotFound : t.pageNotFound;
    if (address.page !== "room" && address.page !== "remote") return t[address.page];
    const home = this.shownHome();
    const words = firstMessagesFor(this.languageNow());
    if (home === undefined || home.freshness === "loading") return words.notice.loading;
    // The id came from the address. Only the name found in the model is shown, as text.
    const model = modelOf(home);
    return address.page === "remote"
      ? model.items.get(address.id)?.name || t.pageNotFound
      : model.rooms.get(address.id)?.name || words.tile.unnamed;
  }

  private columns() {
    return this.screen.columns(this.shownHome()?.settings?.look.textScale);
  }

  /** Home without a title of ours on the screen: the modules draw a clock or a greeting. Its buttons go along. */
  private bare(): boolean {
    return (
      this.address.page === "home" &&
      this.editorHere() === null &&
      isBare(this.shownHome(), this.columns())
    );
  }

  /** Media and Energy are only there while their module is on (contracts 3.3c and 3.3d). */
  private isOff(page: string): boolean {
    return MODULE.test(page) && !this.home?.settings?.[page as "media"];
  }

  /** Whether the room of the address exists. Null while nobody knows. */
  private known(): boolean | null {
    const { address, home } = this;
    if (home === undefined || home.freshness === "loading") return null;
    // A remote is only there for a TV that somebody chose.
    return address.page === "remote"
      ? !!home.settings?.remotes?.has(address.id)
      : address.page === "room"
        ? home.areas.has(address.id)
        : !this.isOff(address.page);
  }

  /** Where the arrow back goes: from a remote to the room of its TV. */
  private above(): Address {
    const { address, home } = this;
    const room =
      address.page === "remote" && home ? modelOf(home).items.get(address.id)?.roomId : null;
    return room ? roomAddress(room) : HOME;
  }

  private top(t: ShellMessages): TemplateResult {
    const { page } = this.address;
    const way =
      this.editorHere()?.way(this.languageNow()) ??
      (INSIDE.test(page) ? { word: t.back, act: () => this.go(this.above()) } : null);
    const title = html`<h1 class="page-title" tabindex="-1" dir="auto">${this.pageTitle(t)}</h1>`;
    if (this.bare()) return html`<div class="sr-only">${title}</div>`;
    return html`<div class="top">
      ${way ? this.round("back", way.word, way.act) : this.menu(t)}
      ${title}${this.tools(t)}
    </div>`;
  }

  private menu(t: ShellMessages) {
    return this.openMenu ? this.round("menu", t.menu, this.openMenu) : nothing;
  }

  /** The pencil and the gear. */
  private tools(t: ShellMessages): TemplateResult {
    const { page } = this.address;
    const inside = page === "room" || page === "loose";
    return html`${
      // The rooms, or the things of one page. Without rooms there is still a look to choose.
      (page === "home" ? this.canEdit() : inside && this.known() && this.canSave())
        ? this.round("pencil", t.edit, () => this.startEditing("user"))
        : nothing
    }
      ${
        page === "home" && this.known() && this.canSave()
          ? this.round("gear", t.look, () => this.startEditing("user", "gear"))
          : nothing
      }`;
  }

  /** A round button next to the title. Its class is the name of its icon. */
  private round(
    icon: "menu" | "back" | "pencil" | "gear",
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

  /**
   * The questions of the setup, while nobody answered them: a card above the rooms (decision 0046).
   * Its file comes only for who sees it, and without it nothing is missing.
   */
  private invite(): TemplateResult | typeof nothing {
    const setup = this.home?.settings?.setup;
    if (!setup || this.home?.freshness !== "live" || !this.canSave()) return nothing;
    void import("./invite.ts").catch(() => undefined);
    return html`<snugboard-invite
      language=${this.languageNow()}
      layer=${setup}
      .route=${this.sourceNow()?.settings}
      .start=${() => this.startEditing(setup, "setup")}
    ></snugboard-invite>`;
  }

  /** The page itself, without its title. */
  protected renderPage(): TemplateResult {
    const language = this.languageNow();
    const address = this.address;
    const t = firstMessagesFor(language).shell;
    if (this.editorHere() !== null)
      return html`<snugboard-edit-page
        .home=${this.home}
        .editor=${this.editor}
        .device=${this.screen}
        language=${language}
      ></snugboard-edit-page>`;
    const home = this.shownHome();
    if (address.page === "home")
      return renderHome({
        home,
        source: this.sourceNow(),
        language,
        screen: this.screen.screen,
        columns: this.columns(),
        lamps: this.lampsOut(),
        go: (next) => this.go(next),
        dialog: this.dialog,
        redraw: () => this.requestUpdate(),
        preload: preloadFiles,
        invite: this.invite(),
        menu: () => this.menu(t),
        tools: () => this.tools(t),
      });
    if (address.page === "unknown" || this.known() === false) {
      return html`<button type="button" class="wide" @click=${() => this.go(HOME)}>${t.toHome}</button>`;
    }
    return this.withRest(
      () =>
        this.pages?.({
          address,
          home,
          source: this.sourceNow(),
          dialog: this.dialog,
          screen: this.screen.screen,
          language,
          edit: this.canSave() ? (layer, view) => void this.startEditing(layer, view) : null,
        }) ?? html``,
    );
  }

  /** Draws `page` when its files are here, and until then says what is going on. */
  protected withRest(page: () => TemplateResult): TemplateResult {
    const language = this.languageNow();
    const { rest } = this;
    if (rest === "ready") return this.withCards(page);
    if (rest === "failed" || rest === "broken")
      return renderLoadFailure(language, rest === "broken" ? null : () => this.loadRest());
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
