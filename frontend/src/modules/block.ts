// <snugboard-block>: the modules on top of Home, under the line that says what needs attention: a greeting,
// a row of summary tiles and the list Now (docs/contracts/3.2-modules.md). One file, that only a home
// with a module that is on fetches. Each part stands by itself: one that fails says so in its place, and
// the rooms below never notice. Only the controls operate something (modules/controls.ts). Names and states are hostile input and go in as text.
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
import { baseStyles, focusStyles } from "../design/styles.ts";
import { tileStyles } from "../design/tile-styles.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { firstIcon, iconStyles } from "../icons/first.ts";
import { icon } from "../icons/icons.ts";
import type { HomePageInput } from "../pages/home-page.ts";
import { MOVED_MS } from "../pages/keep-place.ts";
import { controlsOf } from "./controls.ts";
import {
  greetingOf,
  momentOf,
  type NowLine,
  nowOf,
  type Tile,
  tilesOf,
  weatherOf,
} from "./facts.ts";
import { type ModuleOptions, moduleOptions } from "./options.ts";
import { MODULE_WORDS, type ModuleWords } from "./words.ts";

/** Without `go` it is an example: it shows the same and leads nowhere. */
export type BlockInput = Omit<HomePageInput, "go" | "screen" | "dialog"> &
  Partial<Pick<HomePageInput, "dialog">> & {
    readonly go: ((address: Address) => void) | null;
  };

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

const ICONS: Readonly<Record<Tile["name"], () => TemplateResult>> = {
  climate: () => firstIcon("temperature"),
  media: () => firstIcon("play"),
  security: () => firstIcon("shield"),
  energy: () => icon("bolt"),
};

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

  constructor() {
    super();
    this.all = false;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    iconStyles,
    nameStyles,
    tileStyles,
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
      .greeting {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        margin: var(--sb-space-3) calc(var(--sb-space-4) * -1) 0 0;
      }
      .greeting > * {
        margin-right: var(--sb-space-4);
      }
      .hello {
        font-size: var(--sb-font-size-number-small);
        font-weight: var(--sb-font-weight-light);
      }
      .soft {
        color: var(--sb-text-secondary);
        overflow-wrap: anywhere;
      }
      .clock {
        font-size: var(--sb-font-size-page-title);
        font-weight: var(--sb-font-weight-light);
        font-variant-numeric: tabular-nums;
        letter-spacing: var(--sb-tracking-number);
        line-height: 1.2;
      }
      /* How wide a tile is at least: design/tile-styles.ts. */
      .tiles {
        display: flex;
        flex-wrap: wrap;
        margin-right: calc(var(--sb-space-3) * -1);
      }
      .tiles > * {
        display: flex;
        max-width: calc(100% - var(--sb-space-3));
        margin: var(--sb-space-3) var(--sb-space-3) 0 0;
      }
      .tile,
      .row,
      .more {
        display: flex;
        align-items: center;
        box-sizing: border-box;
        width: 100%;
        margin: 0;
        padding: var(--sb-space-2) var(--sb-space-4);
        background: none;
        color: var(--sb-text-primary);
        border: 0;
        font: inherit;
        text-align: start;
      }
      button {
        cursor: pointer;
      }
      .tile {
        height: 100%;
        min-height: var(--sb-height-row-large);
        border: var(--sb-line-hairline) solid transparent;
        border-radius: var(--sb-radius-card);
      }
      /* Only what can be pressed looks like a card. */
      button.tile {
        background: var(--sb-surface-card);
        border-color: var(--sb-line);
      }
      .tile .sb-icon {
        --sb-icon-size: var(--sb-icon-size-large);
        margin-right: var(--sb-space-3);
        color: var(--sb-text-secondary);
      }
      .tile[data-state="attention"] .sb-icon {
        color: var(--sb-attention);
      }
      .tile[data-state="alarm"] {
        border-color: var(--sb-alarm);
      }
      .tile[data-state="alarm"] .sb-icon {
        color: var(--sb-alarm);
      }
      .tile > span {
        flex: 1 1 0;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .word {
        display: block;
        font-weight: var(--sb-font-weight-strong);
      }
      .tile .soft {
        display: block;
        font-size: var(--sb-font-size-meta);
      }
      h2 {
        margin: var(--sb-space-6) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
        color: var(--sb-text-secondary);
      }
      .list {
        overflow: hidden;
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .list + .unknown {
        margin-top: var(--sb-space-2);
      }
      :host([data-columns]) snugboard-controls {
        --columns: 2;
      }
      .rows {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
      }
      :host([data-columns]) .rows {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        grid-column-gap: var(--sb-space-6);
      }
      /* The first line of each column has its hairline under the edge of the card. */
      .rows,
      .more {
        margin-top: calc(var(--sb-line-hairline) * -1);
      }
      .rows > div,
      .more {
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
      .row {
        min-height: var(--sb-height-row);
        flex-wrap: wrap;
      }
      .row .sb-name {
        flex: 1 1 auto;
        max-width: 100%;
        margin-right: var(--sb-space-3);
      }
      .state {
        color: var(--sb-text-soft);
        overflow-wrap: anywhere;
      }
      /* The ring of a row stays inside the card, which cuts off what sticks out. */
      .list button:focus {
        outline-offset: calc(var(--sb-line-ring-width) * -1);
      }
      .more {
        min-height: var(--sb-height-row);
        color: var(--sb-text-secondary);
      }
    `,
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
    return (this.getRootNode() as Partial<ShadowRoot>).querySelector?.(".floors") ?? null;
  }

  private columns(): void {
    const { width } = this.getBoundingClientRect();
    const em = Number.parseFloat(getComputedStyle(this).fontSize) || 16;
    if (width >= COLUMNS_EM * em) this.dataset.columns = "";
    else delete this.dataset.columns;
  }

  private measured(): void {
    this.columns();
    this.fit();
    const { height } = this.getBoundingClientRect();
    const was = this.height;
    this.height = height;
    if (Math.abs(was - height) < 1 || !this.roomsWereHere) return;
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

  private greeting(
    options: NonNullable<ModuleOptions["greeting"]>,
    model: HomeModel | null,
    t: ModuleWords,
  ): TemplateResult {
    const { source, language, home } = this.input as BlockInput;
    // floor-ok: serverNow is our own HomeSource method, not the browser one
    const now = source?.serverNow() ?? null;
    this.nextMinute(now);
    // Without the time nobody knows whether it is morning, and the clock of the device can be wrong.
    const moment = now === null ? null : momentOf(language, now, home?.timeZone);
    const weather =
      model === null
        ? "\u00a0"
        : ((isLive(model) ? weatherOf(model, options.weather, language) : null) ?? t.noWeather);
    return html`<div class="greeting">
      <div>
        <p class="hello">${moment === null ? t.hello : greetingOf(language, moment.hour)}</p>
        <p class="soft">${moment?.date ?? "\u00a0"}</p>
        ${options.weather.length === 0 ? nothing : html`<p class="soft weather">${weather}</p>`}
      </div>
      <p class="clock">${moment?.clock ?? "\u00a0"}</p>
    </div>`;
  }

  private renderTile({ name, page, text, state }: Tile, t: ModuleWords): TemplateResult {
    const { language, go } = this.input as BlockInput;
    const word =
      name === "media" || name === "energy" ? t[name] : firstMessagesFor(language).shell[name];
    const inside = html`${state === null ? ICONS[name]() : firstIcon(state)}<span
      ><span class="word">${word}</span><span class="soft" dir="auto">${text}</span></span>`;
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
    const page = (this.getRootNode() as Partial<ShadowRoot>).host;
    if (page !== undefined) hearHistory(page as HTMLElement & HistoryHost);
    sendHistory(event.currentTarget as HTMLElement, { entityId });
  }

  private line({ key, name, text, to, details }: NowLine): TemplateResult {
    const { go } = this.input as BlockInput;
    const inside = html`${renderName(name, "")} <span class="state" dir="auto">${text}</span>`;
    return html`<div role="listitem">${
      go === null || (to === null && details === null)
        ? html`<div class="row" data-key=${key}>${inside}</div>`
        : html`<button
            type="button"
            class="row"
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
  ): TemplateResult | typeof nothing {
    if (model === null || (!options.lamps && options.rows.length === 0)) return nothing;
    const title = html`<h2 id="now">${t.now}</h2>`;
    if (!isLive(model)) return html`${title}<p class="soft">${t.notNow}</p>`;
    const { going, unknown } = nowOf(options, model, this.input?.language ?? "en");
    if (going.length + unknown.length === 0) return nothing;
    const rest = going.length - SHOWN;
    const more = unknown.length - NAMES;
    return html`${title}${
      going.length === 0
        ? nothing
        : html`<div class="list">
          <div class="rows" role="list" aria-labelledby="now">${repeat(
            this.all ? going : going.slice(0, SHOWN),
            ({ key }) => key,
            (line) => this.line(line),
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
          }
        </div>`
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
    return html`<div class="all">${
      greeting === null ? nothing : this.safely(() => this.greeting(greeting, model, t), t)
    }${summary === null ? nothing : this.safely(() => this.summary(summary, model, t), t)}${
      now === null ? nothing : this.safely(() => this.now(now, model, t), t)
    }${
      controls === null ? nothing : this.safely(() => this.controls(controls, model, t), t)
    }</div>`;
  }
}

if (!customElements.get("snugboard-block")) customElements.define("snugboard-block", Block);
