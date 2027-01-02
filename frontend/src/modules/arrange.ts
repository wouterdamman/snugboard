// <snugboard-arrange>: Home with modules (docs/contracts/3.2-modules.md). The clock and the weather, the list Now,
// the rooms and the controls, in one, two or three columns. It shows as much as the screen has room for: that is
// measured (modules/fit.ts), and what a person chose wins. One file, that only a home with a module that is on
// fetches. Each part stands by itself: one that fails says so in its place, and the rooms never notice. Names and
// states are hostile input and go in as text. On the page "Extras" it is an example: without `go` it has no rooms,
// leads nowhere and operates nothing.
import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import "../app/shared.ts";
import type { Address } from "../app/address.ts";
import { type HistoryHost, hearHistory } from "../app/hear-history.ts";
import { renderName } from "../cards/base/text.ts";
import { cardTagFor, renderCard } from "../cards/card-for.ts";
import {
  type CardPart,
  needCardParts,
  neededCardParts,
  onCardParts,
  partOf,
  retryCardParts,
} from "../cards/card-parts.ts";
import { sendHistory } from "../cards/history-event.ts";
import { LAMP_RESULT_MS, switchLights } from "../cards/lamps.ts";
import { loadFailureStyles, renderLoadFailure } from "../cards/load-failure.ts";
import { summariseRoom } from "../cards/room-state.ts";
import { modelOf } from "../data/cache.ts";
import { hasFeature } from "../data/features.ts";
import { MEDIA_FEATURES } from "../data/media.ts";
import { isLive, securitySummary } from "../data/security.ts";
import type { FloorGroup, HomeModel, Item } from "../data/types.ts";
import { homeFormStyles } from "../design/home-form-styles.ts";
import { signStyles } from "../design/row-styles.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { messagesFor } from "../i18n/index.ts";
import type { Language } from "../i18n/messages.ts";
import { loadWords } from "../i18n/words.ts";
import { firstIcon, iconStyles } from "../icons/first.ts";
import { homeIcon } from "../icons/home-paths.ts";
import { scrollerOf } from "../layout/frame.ts";
import { floorHeading } from "../pages/heading.ts";
import type { HomePageInput } from "../pages/home-page.ts";
import { KeepPlace, MOVED_MS } from "../pages/keep-place.ts";
import { controlsOf, formOf, lampsOf } from "./controls.ts";
import { momentOf, type NowLine, nowOf, weatherOf } from "./facts.ts";
import { fit, isShown, leastOf, type Pieces, type Shown } from "./fit.ts";
import { goingOn } from "./going-on.ts";
import { greetingOf } from "./greeting.ts";
import { type Folds, keepFitted, keepFolds, readFitted, readFolds } from "./kept-folds.ts";
import { type ModuleOptions, moduleOptions } from "./options.ts";
import { drawSign } from "./signs.ts";
import "./small-tile.ts";
import type { SmallTile } from "./small-tile.ts";
import { MODULE_WORDS, type ModuleWords } from "./words.ts";

/** Without `go` it is an example. */
export type ArrangeInput = Omit<HomePageInput, "go"> & {
  readonly go: ((address: Address) => void) | null;
};
type Example = Pick<HomePageInput, "home" | "source" | "language"> & { readonly go: null };

type Part = "now" | "controls";

/** So many names of things that do not report. The rest is a number. */
const NAMES = 3;
const MINUTE_MS = 60_000;
/** How soon we look again for the time of Home Assistant, which comes a moment after the first data. */
const TIME_WAIT_MS = 1000;
/** A bar of the browser that comes and goes, and no other screen. */
const SAME_SCREEN_PX = 120;
/** So long after the last card came nothing comes or goes because of its height. */
const CALM_MS = 1500;
/** Rooms shown as loading bars. */
const BARS = 6;
/** The size of a tile, in px of the text of the normal size: on a phone, beside the others, and on a large screen. */
const TILE = { phone: 104, normal: 135, large: 165, widest: 310, height: 86, highest: 150 };
/** The type in a tile grows with it, by this part of what the tile grows. */
const TYPE_GROWS = 0.45;
const LARGE_SCREEN = 1500;
/** What stands left and right of the name in its tile. */
const TILE_SIDES = 22;
/** Between two parts that stand under each other. */
const AIR = 12;
/** What the page keeps free under it, and a pixel for what is rounded. */
const PAGE_END = 17;
const EVERYTHING: Shown = { now: Number.POSITIVE_INFINITY, controls: Number.POSITIVE_INFINITY };
/** What a thing itself calls wrong. */
const TROUBLE: readonly unknown[] = ["problem", "error"];

/** The floor that somebody looked at: it is still there on the way back from a room. */
let chosenFloor: FloorGroup["id"] | undefined;

/** What the last press on "all lamps off" says, for a while. */
type Pressed = "sending" | "some" | null;

interface Thing {
  readonly key: string;
  readonly warns: boolean;
  readonly look: () => TemplateResult;
}

export class Arrange extends LitElement {
  static override properties = {
    input: { attribute: false },
    shown: { state: true },
    folds: { state: true },
    floor: { state: true },
    pressed: { state: true },
    wordless: { state: true },
  };

  declare input: ArrangeInput | Example | undefined;
  /** So much fits. */
  declare private shown: Shown;
  /** What a person chose on this device. */
  declare private folds: Folds;
  /** The floor that shows when they show one at a time. */
  declare private floor: FloorGroup["id"] | undefined;
  declare private pressed: Pressed;
  /** The file with the words did not come. On Home nothing else asks for it this early. */
  declare private wordless: boolean;
  private language: Language | undefined;
  private clock: ReturnType<typeof setTimeout> | undefined;
  private told: ReturnType<typeof setTimeout> | undefined;
  private observer: ResizeObserver | undefined;
  private stopParts: (() => void) | undefined;
  /** The size of the screen that was measured. */
  private size = { width: 0, height: 0 };
  /** The screen for which cards were on their way: as high as they usually are, not yet as high as they will be. */
  private first = "";
  /** So much showed there first. */
  private firstShown = EVERYTHING;
  /** Until then the page still loads: the last card came a moment ago, and a picture of it can fail. */
  private calm = 0;
  /** How high everything was when the page was there. */
  private settled = "";
  /** A finger is on the page, or was a moment ago. */
  private touched = false;
  private lift: ReturnType<typeof setTimeout> | undefined;
  private shut: (() => void) | undefined;
  /** Where the rooms stood. */
  private roomsTop: number | null = null;
  /** The things and the form that were measured. */
  private seen = "";
  /** The files of the cards among the controls. */
  private readonly parts = new Set<CardPart>();
  private things: Readonly<Record<Part, readonly Thing[]>> = { now: [], controls: [] };

  constructor() {
    super();
    this.shown = EVERYTHING;
    this.folds = {};
    this.floor = chosenFloor;
    this.pressed = null;
    this.wordless = false;
    new KeepPlace(
      this,
      '[area-id]:not([area-id=""])',
      () => this.renderRoot.querySelector<HTMLElement>(".floors"),
      () => this.around(".page-title")?.focus({ preventScroll: true }),
    );
  }

  static override styles = [
    baseStyles,
    focusStyles,
    iconStyles,
    loadFailureStyles,
    signStyles,
    // After the rest: what it says goes before the sizes above.
    homeFormStyles,
  ];

  /** For KeepPlace. */
  get home(): HomeSnapshot | undefined {
    return this.input?.home;
  }

  private get columns(): 1 | 2 | 3 {
    const { input } = this;
    return input && "columns" in input ? input.columns : 1;
  }

  /** Something of the page around this element. */
  private around(selector: string): HTMLElement | null {
    return (this.getRootNode() as Partial<ShadowRoot>).querySelector?.(selector) ?? null;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this.folds = readFolds();
    this.stopParts = onCardParts(() => this.requestUpdate());
    document.addEventListener("visibilitychange", this.tick);
    window.addEventListener("resize", this.measure);
    window.addEventListener("pointerup", this.lifted);
    window.addEventListener("pointercancel", this.lifted);
    this.addEventListener("pointerdown", this.onPointerDown);
    this.addEventListener("focusout", this.onFocusOut);
    if (typeof ResizeObserver === "function")
      this.observer = new ResizeObserver(() => this.measure());
    if (this.hasUpdated) this.observeParts();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopParts?.();
    document.removeEventListener("visibilitychange", this.tick);
    window.removeEventListener("resize", this.measure);
    window.removeEventListener("pointerup", this.lifted);
    window.removeEventListener("pointercancel", this.lifted);
    clearTimeout(this.clock);
    clearTimeout(this.told);
    clearTimeout(this.lift);
    this.clock = undefined;
    this.observer?.disconnect();
    this.shut?.();
    this.touched = false;
    this.roomsTop = null;
    this.first = "";
    this.size = { width: 0, height: 0 };
  }

  protected override firstUpdated(): void {
    this.observeParts();
  }

  private observeParts(): void {
    for (const part of Array.from(this.renderRoot.querySelectorAll(".form > *")))
      this.observer?.observe(part);
  }

  private readonly onPointerDown = (): void => {
    clearTimeout(this.lift);
    this.touched = true;
  };

  private readonly lifted = (): void => {
    if (!this.touched) return;
    clearTimeout(this.lift);
    this.lift = setTimeout(() => {
      this.touched = false;
      this.measure();
    }, MOVED_MS);
  };

  private readonly onFocusOut = (): void => {
    setTimeout(this.measure);
  };

  /** A tablet that slept has an old time on its screen: it is right at once when it wakes up. */
  private readonly tick = (): void => {
    clearTimeout(this.clock);
    this.clock = undefined;
    if (document.visibilityState !== "hidden") this.requestUpdate();
  };

  /** The next minute of the clock on the screen. */
  private nextMinute(now: number | null): void {
    if (this.clock !== undefined || document.visibilityState === "hidden") return;
    this.clock = setTimeout(
      this.tick,
      now === null ? TIME_WAIT_MS : MINUTE_MS - (now % MINUTE_MS) + 20,
    );
  }

  private words(language: Language): void {
    this.language = language;
    this.wordless = false;
    void loadWords("pages", language, () => this.words(language)).then((result) => {
      this.wordless = result !== "ready";
      this.requestUpdate();
    });
  }

  /** Opens the floor of a room and gives its tile the focus. False: there is no such room. */
  focusRoom(id: string): boolean {
    const home = this.input?.home;
    const of =
      home === undefined || home.freshness === "loading"
        ? undefined
        : modelOf(home).floors.find(({ roomIds }) => roomIds.includes(id));
    if (of === undefined) return false;
    this.floor = chosenFloor = of.id;
    void this.updateComplete.then(() =>
      Array.from(this.renderRoot.querySelectorAll<SmallTile>("snugboard-small-tile")).some((tile) =>
        tile.focusRoom(id),
      ),
    );
    return true;
  }

  // ---- How much fits ----

  /** The rooms move: a finger on its way to one must not operate another (decision 0024). */
  private hold(): void {
    this.shut?.();
    const style = this.renderRoot.querySelector<HTMLElement>(".floors")?.style;
    if (!style) return;
    const press = (events: string) => {
      style.pointerEvents = events;
      style.setProperty("--press", events);
    };
    press("none");
    const timer = setTimeout(() => this.shut?.(), MOVED_MS);
    this.shut = () => {
      clearTimeout(timer);
      this.shut = undefined;
      press("");
    };
  }

  /** As wide as the longest word of a name needs: no word may break, and every floor has the same tiles. */
  private tiles(rooms: HTMLElement, room: number): void {
    const { input } = this;
    if (!input || !("columns" in input) || input.home === undefined) return;
    const floors = rooms.querySelector<HTMLElement>(".floors");
    if (floors === null) return;
    const scale = input.home.settings?.look.textScale ?? 1;
    const gap = 8;
    const brush = document.createElement("canvas").getContext("2d");
    let word = 0;
    if (brush !== null) {
      brush.font = `600 ${14 * scale}px ${getComputedStyle(this).fontFamily}`;
      for (const { name } of Array.from(modelOf(input.home).rooms.values()))
        for (const piece of name.split(/[\s-]+/).slice(0, 20))
          word = Math.max(word, brush.measureText(piece.slice(0, 40)).width);
    }
    const base =
      (this.columns === 1
        ? TILE.phone
        : window.innerWidth >= LARGE_SCREEN
          ? TILE.large
          : TILE.normal) * scale;
    const width = floors.clientWidth;
    const least = Math.max(base, Math.ceil(word) + TILE_SIDES);
    const many = Math.max(1, Math.floor((width + gap + 0.5) / (least + gap)));
    // Not more than the largest floor has: a small house fills the width with larger tiles.
    const largest = Math.max(3, ...modelOf(input.home).floors.map(({ roomIds }) => roomIds.length));
    let count = Math.min(this.columns === 1 ? 3 : largest, many);
    const { style } = floors;
    style.setProperty("--tiles", String(count));
    style.removeProperty("--tile");
    style.removeProperty("--type");
    if (this.columns < 3) return;

    // Room is left under all the floors: every tile grows, and when that is not enough there are fewer beside each
    // other. The browser paints nothing in between.
    const sizes = modelOf(input.home).floors.map(({ roomIds }) => roomIds.length);
    const wide = (beside: number) => (width + gap) / beside - gap;
    /** As high as a tile can be with so many beside each other. */
    const high = (beside: number) => {
      style.setProperty("--tiles", String(beside));
      const rows = sizes.reduce((sum, size) => sum + Math.ceil(size / beside), 0);
      const left = room - rooms.getBoundingClientRect().height;
      return Math.min(TILE.highest * scale, TILE.height * scale + left / Math.max(1, rows));
    };
    let height = high(count);
    while (
      height >= TILE.highest * scale &&
      count > 3 &&
      wide(count - 1) <= TILE.widest * scale &&
      high(count - 1) >= TILE.highest * scale
    )
      count -= 1;
    style.setProperty("--tiles", String(count));
    height = Math.floor(height);
    if (height <= TILE.height * scale) return;
    const grown = 1 + (height / (TILE.height * scale) - 1) * TYPE_GROWS;
    // No word may break because of it.
    const type = Math.max(1, Math.min(grown, (wide(count) - TILE_SIDES) / Math.ceil(word)));
    style.setProperty("--tile", `${height}px`);
    style.setProperty("--type", type.toFixed(3));
  }

  /** Whether something may fold now: never under a finger, nor what has the focus, nor while somebody reads on. */
  private mayFold(): boolean {
    return (
      !this.touched &&
      !this.shadowRoot?.activeElement?.closest(".things") &&
      scrollerOf(this).scrollTop < 1
    );
  }

  /**
   * Reads how high everything is, once, and works out how much shows. For a moment what is folded stands there
   * too: the browser paints nothing in between. The same heights always give the same answer, so this ends.
   */
  private readonly measure = (): void => {
    const rooms = this.renderRoot.querySelector<HTMLElement>(".rooms");
    if (!this.isConnected || this.input?.go == null || rooms === null) return;
    const { clientWidth: width } = document.documentElement;
    const { innerHeight: height } = window;
    const high = (element: Element | null | undefined) =>
      element?.getBoundingClientRect().height ?? 0;
    // Where the first column starts, or on a narrow screen Now: the greeting and the line above it never fold.
    const first = this.columns > 1 ? rooms : this.renderRoot.querySelector(".left");
    const top = (first?.getBoundingClientRect().top ?? 0) + scrollerOf(this).scrollTop;
    const bar = high(this.around('[slot="nav"]'));
    const room = height - top - bar - PAGE_END;
    this.tiles(rooms, room);
    const other =
      Math.abs(width - this.size.width) > 1 ||
      Math.abs(height - this.size.height) >= SAME_SCREEN_PX;
    // What opens the keyboard is a field, and that is a thing with the focus.
    if (!other && !this.mayFold()) return;
    if (this.shadowRoot?.activeElement?.closest("input, .things")) return;
    if (other) this.size = { width, height };

    const parts = (["now", "controls"] as const).map((name) => {
      const box = this.renderRoot.querySelector<HTMLElement>(`[data-part="${name}"]`);
      const list = box?.querySelector<HTMLElement>(".things") ?? null;
      const cells = Array.from(list?.children ?? []) as HTMLElement[];
      const folded = cells.filter((cell) => cell.hidden);
      for (const cell of folded) cell.hidden = false;
      return { name, box, list, cells, folded };
    });
    const pieces = parts.map(({ name, box, list, cells }): Pieces => {
      const style = list && getComputedStyle(list);
      const around = name === "now" ? this.renderRoot.querySelector(".left") : box;
      return {
        all: cells.map((cell, at) => ({
          height: high(cell),
          warns: this.things[name][at]?.warns === true,
        })),
        columns: style?.gridTemplateColumns.split(" ").length ?? 1,
        gap: Number.parseFloat(style?.rowGap ?? "") || 0,
        around: high(around) - high(list),
      };
    });
    const inside = high(rooms);
    for (const { folded } of parts) for (const cell of folded) cell.hidden = true;

    const [now, controls] = pieces as [Pieces, Pieces];
    const next = fit({
      columns: this.columns,
      height: room,
      // With the air between the parts.
      rooms: inside + (this.columns < 3 ? AIR * (3 - this.columns) : 0),
      now,
      controls,
      chosen: {
        now: this.chosen("now", now.all),
        controls: this.chosen("controls", controls.all),
      },
    });
    // Everything stays everything, also when something new goes on.
    let shown: Shown = {
      now: next.now >= now.all.length ? EVERYTHING.now : next.now,
      controls: next.controls >= controls.all.length ? EVERYTHING.controls : next.controls,
    };
    // While the page loads nothing comes or goes: what showed first stays until something changes. What the cards
    // turned out to be counts at once the next time.
    const screen = [
      width,
      height,
      this.columns,
      this.input.home?.settings?.look.textScale,
      JSON.stringify(this.folds),
      now.all.length,
      controls.all.length,
    ].join();
    const heights = `${screen} ${[...now.all, ...controls.all].map(({ height }) => Math.round(height))}`;
    const coming = this.renderRoot.querySelector(".wait") !== null;
    if (coming || (this.first === "" && controls.all.length > 0)) {
      // Also when the files were there already: a card draws itself in steps.
      shown = readFitted(screen) ?? shown;
      this.first = screen;
      this.firstShown = shown;
      this.calm = coming ? Number.POSITIVE_INFINITY : performance.now() + CALM_MS;
    } else if (controls.all.length > 0) {
      keepFitted(screen, shown);
      if (this.first === screen && performance.now() < this.calm) this.settled = heights;
      // Not what shows now: that can still be of another screen, when a tablet turned and turned back.
      if (this.settled === heights) shown = this.firstShown;
    }
    if (shown.now !== this.shown.now || shown.controls !== this.shown.controls) this.shown = shown;
    this.watchRooms();
  };

  /** What a person chose for a list, as a number of things. Undefined: as much as fits. */
  private chosen(part: Part, all: readonly { readonly warns: boolean }[]): number | undefined {
    const open = this.folds[part];
    if (open === undefined) return undefined;
    return open ? all.length : part === "now" ? leastOf(all) : 0;
  }

  private watchRooms(): void {
    const top = this.renderRoot.querySelector<HTMLElement>(".floors")?.offsetTop ?? 0;
    const was = this.roomsTop;
    this.roomsTop = top;
    if (was !== null && Math.abs(was - top) > 1) this.hold();
  }

  protected override willUpdate(_changed: PropertyValues): void {
    const { input } = this;
    if (input && input.language !== this.language) this.words(input.language);
  }

  protected override updated(): void {
    needCardParts(this.parts);
    this.watchRooms();
    if (this.calm === Number.POSITIVE_INFINITY && this.renderRoot.querySelector(".wait") === null)
      this.calm = performance.now() + CALM_MS;
    // The sizes of the parts are watched. What is folded has none, so that is looked at here.
    const seen = JSON.stringify([
      this.columns,
      this.input?.home?.settings?.look.textScale,
      this.folds,
      this.things.now.map(({ key, warns }) => [key, warns]),
      this.things.controls.map(({ key, warns }) => [key, warns]),
    ]);
    if (seen === this.seen) return;
    this.seen = seen;
    this.observeParts();
    // Once the tiles have drawn themselves, and still before the browser paints.
    const tiles = Array.from(this.renderRoot.querySelectorAll<SmallTile>("snugboard-small-tile"));
    void Promise.all(tiles.map((tile) => tile.updateComplete)).then(this.measure);
  }

  // ---- The parts ----

  private line(
    options: NonNullable<ModuleOptions["greeting"]>,
    model: HomeModel | null,
    t: ModuleWords,
    large: boolean,
  ): TemplateResult {
    const { language, home } = this.input as ArrangeInput;
    const now = this.time();
    this.nextMinute(now);
    // Without the time nobody knows whether it is morning, and the clock of the device can be wrong.
    const moment = now === null ? null : momentOf(language, now, home?.timeZone);
    const weather =
      model === null || !isLive(model) ? null : weatherOf(model, options.weather, language);
    const words =
      options.weather.length === 0 || model === null
        ? ""
        : `${moment === null ? "" : " \u00b7 "}${weather?.text ?? t.noWeather}`;
    const clock = html`<p class="clock">${moment?.clock ?? "\u00a0"}</p>`;
    const line = html`<p class="moment soft">${
      weather?.sky === undefined ? nothing : homeIcon(weather.sky)
    }<span>${moment?.date}${words}</span></p>`;
    return html`<div class="line ${large ? "large" : ""}">${large ? [clock, line] : [line, clock]}</div>`;
  }

  /** On a narrow screen: the greeting, or else the name of the page, between the buttons of the page. */
  private greeting(greets: boolean): TemplateResult {
    const { language, home } = this.input as ArrangeInput;
    return html`<div class="hello">
      <slot name="menu"></slot>
      <p class="title" aria-hidden=${greets ? nothing : "true"}>${
        greets
          ? greetingOf(language, this.time(), home?.timeZone)
          : firstMessagesFor(language).shell.home
      }</p>
      <slot name="tools"></slot>
    </div>`;
  }

  /** The history pop-up is one of the page. Nothing else asked it to listen when only Home was open. */
  private openHistory(event: Event, entityId: string): void {
    const page = (this.getRootNode() as Partial<ShadowRoot>).host;
    if (page !== undefined) hearHistory(page as HTMLElement & HistoryHost);
    sendHistory(event.currentTarget as HTMLElement, { entityId });
  }

  private going({ key, name, text, spoken, to, details, sign, warns }: NowLine): TemplateResult {
    const { go } = this.input as ArrangeInput;
    const inside = html`<span class="sign">${drawSign(sign)}</span
      ><span class="both">${renderName(name, "")} <span class="says" data-warns=${warns ? "true" : nothing} dir="auto">${
        warns ? firstIcon("attention") : nothing
      }${
        spoken === null
          ? text
          : html`<span aria-hidden="true">${text}</span><span class="sr-only">${spoken}</span>`
      }</span></span>`;
    return go === null || (to === null && details === null)
      ? html`<div class="thing" data-key=${key}>${inside}</div>`
      : html`<button
          type="button"
          class="thing"
          data-key=${key}
          aria-haspopup=${details === null ? nothing : "dialog"}
          @click=${(event: Event) => (to === null ? this.openHistory(event, details ?? "") : go(to))}
        >${inside}</button>`;
  }

  /** A list that shows as much as fits, under a heading that says how much does not. */
  private folding(
    part: Part,
    word: string,
    t: ModuleWords,
    things: readonly Thing[],
  ): TemplateResult {
    this.things = { ...this.things, [part]: things };
    const example = this.input?.go == null;
    const count = example ? things.length : (this.chosen(part, things) ?? this.shown[part]);
    const hidden = things.filter((thing, place) => !isShown(place, count, thing)).length;
    // Something can fold: otherwise a button would do nothing. On a wide screen where everything stands, only who
    // chose before needs it, and never does it go while it has the focus.
    const least = part === "now" ? leastOf(things) : 0;
    const folds =
      things.some((thing, place) => !isShown(place, least, thing)) &&
      (this.columns < 3 ||
        hidden > 0 ||
        this.folds[part] !== undefined ||
        this.shadowRoot?.activeElement?.closest("h2")?.id === part);
    const turn = () => {
      this.folds = { ...this.folds, [part]: hidden > 0 };
      keepFolds(this.folds);
    };
    return html`<h2 id=${part}>${
      example || !folds
        ? word
        : html`<button
            type="button"
            class="fold"
            aria-expanded=${hidden === 0 ? "true" : "false"}
            aria-controls=${`${part}-things`}
            @click=${turn}
          ><span>${word}</span><span class="more">${hidden > 0 ? t.more(hidden) : t.fewer}${firstIcon("forward")}</span></button>`
    }</h2>
      <div id=${`${part}-things`} class="things" role="list" aria-labelledby=${part}>${repeat(
        things,
        ({ key }) => key,
        (thing, place) =>
          html`<div role="listitem" ?hidden=${!isShown(place, count, thing)}>${thing.look()}</div>`,
      )}</div>`;
  }

  private now(
    options: NonNullable<ModuleOptions["now"]>,
    model: HomeModel | null,
    t: ModuleWords,
  ): TemplateResult | typeof nothing {
    if (model === null || (!options.lamps && options.rows.length === 0)) return nothing;
    const title = html`<h2 id="now">${t.now}</h2>`;
    if (!isLive(model)) return html`${title}<p class="soft">${t.notNow}</p>`;
    const { going, unknown } = nowOf(options, model, this.input?.language ?? "en");
    // Its column stands there all the same, and says why it is empty.
    if (going.length + unknown.length === 0)
      return this.columns > 1 ? html`${title}<p class="soft">${t.nothing}</p>` : nothing;
    const more = unknown.length - NAMES;
    return html`${
      going.length === 0
        ? title
        : this.folding(
            "now",
            t.now,
            t,
            going.map((line) => ({
              key: line.key,
              warns: line.warns,
              look: () => this.going(line),
            })),
          )
    }${
      unknown.length === 0
        ? nothing
        : html`<p class="soft unknown">${t.notKnown}: ${unknown
            .slice(0, NAMES)
            .map((name, at) => html`${at === 0 ? "" : ", "}${renderName(name, "")}`)}${
            more > 0 ? ` +${more}` : nothing
          }</p>`
    }`;
  }

  private async lampsOff(ids: readonly string[]): Promise<void> {
    const { source, home } = this.input as ArrangeInput;
    if (source === undefined || home === undefined || this.pressed === "sending") return;
    this.pressed = "sending";
    clearTimeout(this.told);
    const live = () => {
      const now = this.input?.home;
      return this.isConnected && now?.connection === "connected" && now.freshness === "live";
    };
    const { failed, unknown } = await switchLights(
      ids,
      "turn_off",
      (action) => source.call(action),
      live,
    );
    this.pressed = failed + unknown > 0 ? "some" : null;
    if (this.pressed !== null)
      this.told = setTimeout(() => {
        this.pressed = null;
      }, LAMP_RESULT_MS);
  }

  /** All the lamps off, as the last line. Like the lamp of a room it leaves a lamp that asks first alone. */
  private lamps(home: HomeSnapshot, model: HomeModel, t: ModuleWords): Thing | null {
    const { some, on, ids } = lampsOf(home, model);
    if (!some) return null;
    const usable =
      ids.length > 0 && home.connection === "connected" && home.freshness === "live" && !this.busy;
    const says = this.pressed === "some" ? t.someLeft : on > 0 ? t.lampsOn(on) : t.noneOn;
    return {
      key: "",
      warns: false,
      look: () => html`<div class="thing">
        <span class="sign" data-tone=${on > 0 ? "active" : "idle"}>${drawSign("light")}</span
        ><span class="both"><span class="sb-name">${t.allLamps}</span> <span class="soft" role="status">${says}</span></span
        ><button
          type="button"
          class="press"
          aria-label=${`${t.allOff}: ${t.allLamps}`}
          aria-disabled=${usable ? "false" : "true"}
          aria-busy=${this.busy ? "true" : "false"}
          @click=${() => {
            if (usable) void this.lampsOff(ids);
          }}
        >${t.allOff}</button>
      </div>`,
    };
  }

  private get busy(): boolean {
    return this.pressed === "sending";
  }

  // floor-ok: serverNow is our own HomeSource method, not the browser one
  private readonly time = () => this.input?.source?.serverNow() ?? null;

  private control(item: Item, warns: boolean): Thing {
    const { home, source, language, go } = this.input as ArrangeInput;
    const { dialog = null } = this.input as Partial<ArrangeInput>;
    const form = formOf(item);
    const part = partOf(item);
    if (part !== null && go !== null) this.parts.add(part);
    // One that can play along always gets the card that knows groups: so a card never changes under a hand.
    const speaker = item.kind === "media" && hasFeature(item, MEDIA_FEATURES.grouping);
    if (speaker && go !== null) this.parts.add("group");
    const tag = speaker ? "snugboard-group-card" : cardTagFor(item);
    return {
      key: item.id,
      warns,
      look: () =>
        go === null
          ? html`<div class="thing">${renderName(item.name, "")}</div>`
          : messagesFor(language) === undefined || !customElements.get(tag)
            ? // The card or its words are on their way: as high as it will be.
              html`<div class="thing wait ${item.kind}" aria-busy="true">${renderName(item.name, "")}</div>`
            : html`<div class=${form === "row" ? "surface" : ""}>${renderCard(
                item,
                { home, source, dialog, language, now: this.time },
                form,
                tag,
              )}</div>`,
    };
  }

  private controls(
    options: NonNullable<ModuleOptions["controls"]>,
    model: HomeModel | null,
    t: ModuleWords,
  ): TemplateResult | typeof nothing {
    const { home, language } = this.input as ArrangeInput;
    if (model === null || home === undefined) return nothing;
    const items = controlsOf(home, model, options.items);
    // floor-ok: silent is our own list, not a browser API
    const { alarm, open, silent } = securitySummary(model);
    // floor-ok: the same
    const looks = new Set([...alarm, ...open, ...silent].map(({ id }) => id));
    const lamps = options.lamps ? this.lamps(home, model, t) : null;
    const things = items.map((item) =>
      this.control(item, looks.has(item.id) || TROUBLE.includes(goingOn(item))),
    );
    if (lamps !== null) things.push(lamps);
    if (things.length === 0) return nothing;
    const parts = neededCardParts();
    const broken =
      this.input?.go != null && (this.wordless || parts === "failed" || parts === "broken");
    return html`${this.folding("controls", t.controls, t, things)}${
      broken
        ? renderLoadFailure(
            language,
            parts === "broken"
              ? null
              : () => {
                  if (this.wordless) this.words(language);
                  retryCardParts();
                },
          )
        : nothing
    }`;
  }

  private room(input: HomePageInput, areaId: string): TemplateResult {
    return html`<div role="listitem"><snugboard-small-tile
        .home=${input.home}
        .source=${input.source as HomeSource | undefined}
        area-id=${areaId}
        language=${input.language}
        compact
      ></snugboard-small-tile></div>`;
  }

  private tab(
    floor: FloorGroup,
    at: number,
    floors: readonly FloorGroup[],
    model: HomeModel,
    open: FloorGroup | undefined,
  ): TemplateResult {
    const { home, language } = this.input as HomePageInput;
    const t = firstMessagesFor(language).shell;
    const show = ({ id }: FloorGroup) => {
      this.floor = chosenFloor = id;
    };
    const keys = (event: KeyboardEvent) => {
      const last = floors.length - 1;
      const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const place = to < 0 ? last : to > last ? 0 : to;
      show(floors[place] as FloorGroup);
      void this.updateComplete.then(() =>
        this.renderRoot.querySelectorAll<HTMLElement>("[role=tab]")[place]?.focus(),
      );
    };
    const looks = floor.roomIds.some((id) =>
      /^(alarm|attention)$/.test(summariseRoom(home, id).state),
    );
    const chosen = floor === open;
    return html`<button
      type="button"
      role="tab"
      id=${`tab-${at}`}
      aria-selected=${chosen ? "true" : "false"}
      aria-controls=${`floor-${at}`}
      tabindex=${chosen ? 0 : -1}
      @click=${() => show(floor)}
      @keydown=${keys}
    ><span dir="auto">${floorHeading(floor, model, t)}</span>${
      looks ? html`${firstIcon("attention")}<span class="sr-only">, ${t.attention}</span>` : nothing
    }</button>`;
  }

  /** All the floors under each other, or one at a time with tabs above it. */
  private rooms(input: HomePageInput, model: HomeModel | null, t: ModuleWords): TemplateResult {
    if (model === null)
      return html`<div class="floors"><div class="tiles" role="list">${Array.from({ length: BARS }, () => this.room(input, ""))}</div></div>`;
    const words = firstMessagesFor(input.language).shell;
    const floors = model.floors.filter(({ roomIds }) => roomIds.length > 0);
    const tabs = this.columns < 3 && floors.length > 1;
    const open = floors.find(({ id }) => id === this.floor) ?? floors[0];
    return html`${
      tabs
        ? html`<div class="tabs" role="tablist" aria-label=${t.floors}>${repeat(
            floors,
            ({ id }) => id,
            (floor, at) => this.tab(floor, at, floors, model, open),
          )}</div>`
        : nothing
    }<div class="floors">${repeat(
      floors,
      ({ id }) => id,
      (floor, at) => html`<section
          id=${`floor-${at}`}
          role=${tabs ? "tabpanel" : nothing}
          aria-labelledby=${tabs ? `tab-${at}` : nothing}
          ?hidden=${tabs && floor !== open}
        >
          ${tabs ? nothing : html`<h2 dir="auto">${floorHeading(floor, model, words)}</h2>`}
          <div class="tiles" role="list">${repeat(floor.roomIds, String, (id) => this.room(input, id))}</div>
        </section>`,
    )}</div><slot name="rest"></slot>`;
  }

  /** A part that goes wrong takes nothing else with it. */
  private safely(make: () => TemplateResult | typeof nothing, t: ModuleWords) {
    try {
      return make();
    } catch {
      return html`<p class="soft failed">${t.failed}</p>`;
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    const { input, columns } = this;
    if (input === undefined) return nothing;
    const { home, language } = input;
    const t = MODULE_WORDS[language];
    const model = home === undefined || home.freshness === "loading" ? null : modelOf(home);
    const { greeting, now, controls } = moduleOptions(home?.settings?.modules ?? []);
    this.things = { now: [], controls: [] };
    // A column of its own only for who chose something for Now: else the rooms have the whole width.
    const aside = columns > 1 && now !== null && (now.lamps || now.rows.length > 0);
    const alarm = model !== null && securitySummary(model).state === "alarm";
    const top = html`<slot name="top"></slot>`;
    const line =
      greeting === null ? nothing : this.safely(() => this.line(greeting, model, t, aside), t);
    const going = now === null ? nothing : this.safely(() => this.now(now, model, t), t);
    const side =
      controls === null ? nothing : this.safely(() => this.controls(controls, model, t), t);
    return html`<div
      class="form"
      data-columns=${columns}
      ?data-aside=${aside}
      ?data-side=${side !== nothing}
      ?data-example=${input.go === null}
    >
      ${columns === 1 ? this.greeting(greeting !== null) : nothing}
      <div class="above ${alarm ? "alarm" : ""}">${alarm ? top : nothing}<slot name="invite"></slot></div>
      <div class="left">${line}${alarm ? nothing : top}<div data-part="now">${going}</div></div>
      ${input.go === null ? nothing : html`<div class="rooms">${this.rooms(input as HomePageInput, model, t)}</div>`}
      ${side === nothing ? nothing : html`<div class="side" data-part="controls">${side}</div>`}
    </div>`;
  }
}

if (!customElements.get("snugboard-arrange")) customElements.define("snugboard-arrange", Arrange);
