// <snugboard-block>: the modules on top of Home: the date, the weather and the clock, a row of summary tiles,
// the list Now and the controls (docs/contracts/3.2-modules.md). Home says with `parts` which of them an
// element draws, because they stand in two places. One file, that only a home with a module that is on
// fetches. Each part stands by itself: one that fails says so in its place, and the rooms never notice. Only the controls operate something (modules/controls.ts). Names and states are hostile input and go in as text.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import "../app/shared.ts";
import type { Address } from "../app/address.ts";
import { type HistoryHost, hearHistory } from "../app/hear-history.ts";
import { nameStyles, renderName } from "../cards/base/text.ts";
import { sendHistory } from "../cards/history-event.ts";
import { modelOf } from "../data/cache.ts";
import { isLive } from "../data/security.ts";
import type { HomeModel } from "../data/types.ts";
import { blockStyles } from "../design/block-styles.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { iconStyles } from "../icons/first.ts";
import { homeIcon } from "../icons/home-paths.ts";
import type { HomePageInput } from "../pages/home-page.ts";
import { MOVED_MS } from "../pages/keep-place.ts";
// With the file around it: then what they share is no file of its own.
import "./arrange.ts";
import type { BlockPart } from "./arrange.ts";
import { controlsOf } from "./controls.ts";
import { momentOf, type NowLine, nowOf, type Tile, tilesOf, weatherOf } from "./facts.ts";
import { greetingOf } from "./greeting.ts";
import { type ModuleOptions, moduleOptions } from "./options.ts";
import { drawSign } from "./signs.ts";
import { MODULE_WORDS, type ModuleWords } from "./words.ts";

/** Without `go` it is an example: it shows every part and leads nowhere. */
export type BlockInput = Omit<
  HomePageInput,
  "go" | "screen" | "wide" | "dialog" | "redraw" | "preload"
> &
  Partial<Pick<HomePageInput, "screen" | "dialog" | "redraw">> & {
    readonly go: ((address: Address) => void) | null;
    readonly parts?: readonly BlockPart[];
  };
const EVERY: readonly BlockPart[] = ["line", "summary", "now", "controls"];

/** Room that stood free for the block and is not used stays free up to this: about a row. More is a hole. */
const SLACK_PX = 48;
/** So many rows without a press on "more". */
export const SHOWN = 6;
/** So many names of things that do not report. The rest is a number. */
const NAMES = 3;
/** Two columns from this width, in em of the text: two of 22 em, as on the page of a room. */
const COLUMNS_EM = 44;
const MINUTE_MS = 60_000;
/** How soon we look again for the time of Home Assistant, which comes a moment after the first data. */
const TIME_WAIT_MS = 1000;

export class Block extends LitElement {
  static override properties = {
    input: { attribute: false },
    all: { state: true },
  };

  declare input: BlockInput | undefined;
  /** Every row of Now shows. */
  declare private all: boolean;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private observer: ResizeObserver | undefined;
  private height = -1;
  /** The room that Home kept free while the file was on its way (`waiting` in pages/home-page.ts). */
  private kept = 0;
  /** The rooms stood there already, and not only the loading bars. */
  private roomsWereHere = false;
  private shut: ReturnType<typeof setTimeout> | undefined;
  /** What the title of Home says now, as far as we know. */
  private hello = "";
  /** The texts of the tiles that were measured. */
  private said = "";

  constructor() {
    super();
    this.all = false;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    iconStyles,
    nameStyles,
    css`
      :host {
        display: block;
        font-size: var(--sb-font-size-body);
      }
      .all {
        display: flow-root;
      }
      p,
      h2 {
        margin: 0;
      }
      .title {
        font-size: var(--sb-font-size-number-small);
        font-weight: var(--sb-font-weight-strong);
      }
      .line {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
      }
      .line > .moment {
        margin-right: var(--sb-space-3);
      }
      .moment {
        display: flex;
        align-items: center;
      }
      .moment > .sb-icon {
        margin-right: var(--sb-space-2);
      }
      .soft {
        color: var(--sb-text-secondary);
        overflow-wrap: anywhere;
      }
      .clock {
        font-weight: var(--sb-font-weight-light);
        font-variant-numeric: tabular-nums;
        letter-spacing: var(--sb-tracking-number);
      }
      /* One row of equal tiles. When a word does not fit: two in a row, or one. */
      .tiles {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
        grid-gap: var(--sb-space-2);
        margin-top: var(--sb-space-4);
      }
      .tiles[data-form] {
        grid-auto-flow: row;
        grid-template-columns: minmax(0, 1fr);
      }
      .tiles[data-form="two"] {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .tiles[data-form="two"] > :last-child:nth-child(odd) {
        grid-column: span 2;
      }
      .tile,
      .card,
      .row,
      .more {
        display: flex;
        align-items: center;
        box-sizing: border-box;
        width: 100%;
        margin: 0;
        background: none;
        color: var(--sb-text-primary);
        border: 0;
        font: inherit;
        text-align: start;
      }
      button {
        cursor: pointer;
      }
      .tile,
      .card,
      .list,
      .pairs + .more {
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .tile,
      .card {
        height: 100%;
      }
      .tile {
        flex-direction: column;
        align-items: stretch;
        justify-content: space-between;
      }
      .word,
      .card .sb-name {
        display: block;
        font-size: var(--sb-font-size-meta);
        color: var(--sb-text-secondary);
      }
      .phone .word {
        font-size: var(--sb-font-size-label);
      }
      .says {
        display: block;
        font-weight: var(--sb-font-weight-strong);
      }
      .tiles[data-form="one"] .tile > * {
        overflow-wrap: anywhere;
      }
      .tile[data-state="alarm"] {
        border-color: var(--sb-alarm);
      }
      .says[data-state="on"],
      .card .says,
      .row .says {
        color: var(--sb-accent-text);
      }
      .says[data-state="attention"] {
        color: var(--sb-attention);
      }
      .says[data-state="alarm"] {
        color: var(--sb-alarm);
      }
      h2 {
        margin: var(--sb-space-6) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
        color: var(--sb-text-secondary);
      }
      .sign {
        flex: none;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--sb-accent-soft);
        color: var(--sb-accent-text);
        border-radius: var(--sb-radius-inner);
      }
      .card > :last-child {
        flex: 1 1 0;
        min-width: 0;
      }
      /* The name and the value, the value at the right, or under the name when they do not both fit. */
      .both {
        flex: 1 1 0;
        min-width: 0;
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
      }
      .both > * {
        max-width: 100%;
      }
      .both .sb-name {
        margin-right: var(--sb-space-3);
      }
      .says {
        overflow-wrap: break-word;
      }
      .card .says,
      .row .says {
        overflow-wrap: anywhere;
      }
      .list {
        overflow: hidden;
      }
      .rows > * + *::before {
        content: "";
        display: block;
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
      .list + .unknown,
      .pairs + .unknown,
      .more + .unknown {
        margin-top: var(--sb-space-2);
      }
      :host([data-columns]) snugboard-controls {
        --columns: 2;
      }
      /* The ring of a row stays inside the card, which cuts off what sticks out. */
      .list button:focus {
        outline-offset: calc(var(--sb-line-ring-width) * -1);
      }
      .more {
        justify-content: center;
        min-height: var(--sb-height-tap-min);
        padding: var(--sb-space-2) var(--sb-space-4);
        color: var(--sb-text-secondary);
      }
      .list > .more {
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
      .pairs + .more {
        margin-top: var(--sb-space-2);
      }
    `,
    // After the rest: what it says goes before the sizes above.
    blockStyles,
  ];

  override connectedCallback(): void {
    // Before our own content comes: what stands here now is the room that Home kept free.
    this.kept = this.renderRoot === undefined ? this.getBoundingClientRect().height : 0;
    if (this.kept > 0) {
      this.style.setProperty("min-height", `${this.kept}px`);
      this.height = this.kept;
      this.roomsWereHere = true;
    }
    super.connectedCallback();
    // Before the first draw, or the rooms would jump once and back.
    this.columns();
    document.addEventListener("visibilitychange", this.tick);
    if (typeof ResizeObserver !== "function") return;
    this.observer = new ResizeObserver(() => this.measured());
    this.observer.observe(this);
    if (this.hasUpdated) this.observeAll();
  }

  protected override firstUpdated(): void {
    this.observeAll();
  }

  private get content(): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(".all");
  }

  private observeAll(): void {
    const all = this.content;
    if (all !== null) this.observer?.observe(all);
  }

  /** The kept room goes as soon as it is too small, or so large that it is a hole. */
  private fit(): void {
    const all = this.content;
    if (this.kept === 0 || all === null || !this.hasUpdated) return;
    const free = this.kept - all.getBoundingClientRect().height;
    if (free >= 0 && free <= SLACK_PX) return;
    this.kept = 0;
    this.style.removeProperty("min-height");
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    document.removeEventListener("visibilitychange", this.tick);
    clearTimeout(this.timer);
    this.timer = undefined;
    this.observer?.disconnect();
    this.letGo();
    this.height = -1;
    this.roomsWereHere = false;
  }

  /** A tablet that slept has an old time on its screen: it is right at once when it wakes up. */
  private readonly tick = (): void => {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (document.visibilityState !== "hidden") this.requestUpdate();
  };

  /** The next minute of the clock on the screen. */
  private nextMinute(now: number | null): void {
    if (this.timer !== undefined || document.visibilityState === "hidden") return;
    this.timer = setTimeout(
      this.tick,
      now === null ? TIME_WAIT_MS : MINUTE_MS - (now % MINUTE_MS) + 20,
    );
  }

  /** The rooms, which are not ours: they only move because of us. */
  private rooms(): HTMLElement | null {
    const around = (this.getRootNode() as Partial<ShadowRoot>).host;
    return around?.querySelector<HTMLElement>(".floors") ?? null;
  }

  /** Next to the rooms, and not above them: then they stay where they are. */
  private beside(): boolean {
    const rooms = this.rooms();
    return (
      rooms !== null && rooms.getBoundingClientRect().left >= this.getBoundingClientRect().right
    );
  }

  private columns(): void {
    const { width } = this.getBoundingClientRect();
    const em = Number.parseFloat(getComputedStyle(this).fontSize) || 16;
    if (width >= COLUMNS_EM * em) this.dataset.columns = "";
    else delete this.dataset.columns;
  }

  /** Whether every word of the tiles fits, in the fewest rows that it does in. */
  private fitTiles(): void {
    const tiles = this.renderRoot.querySelector<HTMLElement>(".tiles");
    if (tiles === null) return;
    const words = Array.from(tiles.querySelectorAll(".word, .says"));
    for (const form of ["", "two", "one"]) {
      if (form === "") delete tiles.dataset.form;
      else tiles.dataset.form = form;
      if (words.every((word) => word.scrollWidth <= word.clientWidth)) return;
    }
  }

  protected override updated(): void {
    const said = this.renderRoot.querySelector(".tiles")?.textContent ?? "";
    if (said === this.said) return;
    this.said = said;
    this.fitTiles();
  }

  private measured(): void {
    this.columns();
    this.fitTiles();
    this.fit();
    const { height } = this.getBoundingClientRect();
    const was = this.height;
    this.height = height;
    if (Math.abs(was - height) < 1 || !this.roomsWereHere || this.beside()) return;
    // The rooms moved: a finger on its way to one must not operate another (decision 0024).
    this.letGo();
    this.press("none");
    this.shut = setTimeout(() => this.letGo(), MOVED_MS);
  }

  private letGo(): void {
    if (this.shut === undefined) return;
    clearTimeout(this.shut);
    this.shut = undefined;
    this.press("");
  }

  private press(events: "none" | ""): void {
    const style = this.rooms()?.style;
    if (!style) return;
    style.pointerEvents = events;
    style.setProperty("--press", events);
  }

  protected override willUpdate(_changed: PropertyValues): void {
    // Not in the draw that puts both there: only from the next change of size on.
    if (!this.roomsWereHere && this.rooms() !== null)
      setTimeout(() => {
        this.roomsWereHere = this.isConnected;
      });
  }

  private line(
    options: NonNullable<ModuleOptions["greeting"]>,
    model: HomeModel | null,
    t: ModuleWords,
    part: BlockPart,
  ): TemplateResult {
    const { source, language, home, go, redraw } = this.input as BlockInput;
    // floor-ok: serverNow is our own HomeSource method, not the browser one
    const now = source?.serverNow() ?? null;
    this.nextMinute(now);
    // Without the time nobody knows whether it is morning, and the clock of the device can be wrong.
    const moment = now === null ? null : momentOf(language, now, home?.timeZone);
    const hello = greetingOf(language, now, home?.timeZone);
    // The title of Home says it, and the page draws that.
    if (hello !== this.hello) setTimeout(() => redraw?.());
    this.hello = hello;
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
    return part === "clock"
      ? html`<div class="left">${clock}${line}</div>`
      : html`${go === null ? html`<p class="title">${hello}</p>` : nothing}
        <div class="line">${line}${clock}</div>`;
  }

  private renderTile({ name, page, text, state }: Tile, t: ModuleWords): TemplateResult {
    const { language, go } = this.input as BlockInput;
    const word =
      name === "media" || name === "energy" ? t[name] : firstMessagesFor(language).shell[name];
    const inside = html`<span class="word">${word}</span> <span
        class="says"
        data-state=${state ?? nothing}
        dir="auto"
      >${text}</span>`;
    return html`<div role="listitem">${
      page === null || go === null
        ? html`<div class="tile" data-name=${name} data-state=${state ?? nothing}>${inside}</div>`
        : html`<button
            type="button"
            class="tile"
            data-name=${name}
            data-state=${state ?? nothing}
            @click=${() => go({ page })}
          >${inside}</button>`
    }</div>`;
  }

  private summary(
    options: NonNullable<ModuleOptions["summary"]>,
    model: HomeModel | null,
    t: ModuleWords,
  ): TemplateResult | typeof nothing {
    if (model === null) return html`<div class="tiles"><div class="tile"></div></div>`;
    const tiles = tilesOf(model, this.input?.language ?? "en", options.energy);
    return tiles.length === 0
      ? nothing
      : html`<div class="tiles" role="list" aria-label=${t.summary}>${repeat(
          tiles,
          ({ name }) => name,
          (tile) => this.renderTile(tile, t),
        )}</div>`;
  }

  /** The history pop-up is one of the page. Nothing else asked it to listen when only Home was open. */
  private openHistory(event: Event, entityId: string): void {
    const around = (this.getRootNode() as Partial<ShadowRoot>).host;
    const page = (around?.getRootNode() as Partial<ShadowRoot> | undefined)?.host;
    if (page !== undefined) hearHistory(page as HTMLElement & HistoryHost);
    sendHistory(event.currentTarget as HTMLElement, { entityId });
  }

  private thing(
    { key, name, text, to, details, sign }: NowLine,
    form: "card" | "row",
  ): TemplateResult {
    const { go } = this.input as BlockInput;
    const inside = html`<span class="sign">${drawSign(sign)}</span
      ><span class=${form === "row" ? "both" : ""}>${renderName(name, "")} <span class="says" dir="auto">${text}</span></span>`;
    return html`<div role="listitem">${
      go === null || (to === null && details === null)
        ? html`<div class=${form} data-key=${key}>${inside}</div>`
        : html`<button
            type="button"
            class=${form}
            data-key=${key}
            aria-haspopup=${details === null ? nothing : "dialog"}
            @click=${(event: Event) => (to === null ? this.openHistory(event, details ?? "") : go(to))}
          >${inside}</button>`
    }</div>`;
  }

  private now(
    options: NonNullable<ModuleOptions["now"]>,
    model: HomeModel | null,
    t: ModuleWords,
    beside: boolean,
  ): TemplateResult | typeof nothing {
    if (model === null || (!options.lamps && options.rows.length === 0)) return nothing;
    const title = html`<h2 id="now">${t.now}</h2>`;
    if (!isLive(model)) return html`${title}<p class="soft">${t.notNow}</p>`;
    const { going, unknown } = nowOf(options, model, this.input?.language ?? "en");
    // Its column stands there all the same, and says why it is empty.
    if (going.length + unknown.length === 0)
      return beside ? html`${title}<p class="soft">${t.nothing}</p>` : nothing;
    const rest = going.length - SHOWN;
    const more = unknown.length - NAMES;
    const { screen = "phone" } = this.input as BlockInput;
    const list = html`<div
        class=${beside ? "rows" : screen === "phone" ? "pairs" : "pairs roomy"}
        role="list"
        aria-labelledby="now"
      >${repeat(
        this.all ? going : going.slice(0, SHOWN),
        ({ key }) => key,
        (line) => this.thing(line, beside ? "row" : "card"),
      )}</div>${
        rest <= 0
          ? nothing
          : html`<button
              type="button"
              class="more"
              aria-expanded=${this.all ? "true" : "false"}
              @click=${() => {
                this.all = !this.all;
              }}
            >${this.all ? t.fewer : t.more(rest)}</button>`
      }`;
    return html`${title}${
      going.length === 0 ? nothing : beside ? html`<div class="list">${list}</div>` : list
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

  /** The example leads nowhere and operates nothing: there it has only the names. */
  private controls(
    options: NonNullable<ModuleOptions["controls"]>,
    model: HomeModel | null,
    t: ModuleWords,
  ): TemplateResult | typeof nothing {
    const { home, source, dialog, language, go } = this.input as BlockInput;
    if (model === null || home === undefined) return nothing;
    const items = controlsOf(home, options.items);
    if (items.length === 0) return nothing;
    return html`<h2>${t.controls}</h2>${
      go === null
        ? html`<div class="list"><div class="rows" role="list">${items.map(
            ({ name }) =>
              html`<div role="listitem"><div class="row">${renderName(name, "")}</div></div>`,
          )}</div></div>`
        : html`<snugboard-controls
            .items=${items}
            .home=${home}
            .source=${source}
            .dialog=${dialog ?? null}
            language=${language}
          ></snugboard-controls>`
    }`;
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
    const { input } = this;
    if (input === undefined) return nothing;
    const { home, language } = input;
    const t = MODULE_WORDS[language];
    const model = home === undefined || home.freshness === "loading" ? null : modelOf(home);
    const { greeting, summary, now, controls } = moduleOptions(home?.settings?.modules ?? []);
    const { parts = EVERY, screen = "phone" } = input;
    const beside = parts.includes("clock");
    const draw: Readonly<Record<BlockPart, () => TemplateResult | typeof nothing>> = {
      line: () => (greeting === null ? nothing : this.line(greeting, model, t, "line")),
      clock: () => (greeting === null ? nothing : this.line(greeting, model, t, "clock")),
      summary: () => (summary === null ? nothing : this.summary(summary, model, t)),
      now: () => (now === null ? nothing : this.now(now, model, t, beside)),
      controls: () => (controls === null ? nothing : this.controls(controls, model, t)),
    };
    return html`<div class="all ${screen}">${parts.map((part) => this.safely(draw[part], t))}</div>`;
  }
}

if (!customElements.get("snugboard-block")) customElements.define("snugboard-block", Block);
