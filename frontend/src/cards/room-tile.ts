import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { STATE_CUES, stateStyles } from "../design/states.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { formatNumber } from "../i18n/format.ts";
import { firstIcon, iconStyles } from "../icons/first.ts";
import { NOTICE_ICONS } from "./base/notice.ts";
import { nameStyles, renderName } from "./base/text.ts";
import { LAMP_RESULT_MS, type LampResult, switchLights } from "./lamps.ts";
import { sendNavigate } from "./navigate.ts";
import { type RoomSummary, summariseRoom, switchableLights } from "./room-state.ts";
import { stringsFor, type TileStrings } from "./strings.ts";

/** The least room for the name next to a message about the lamp, in its own font size. */
const NAME_MIN_EM = 4.5;

/** The words next to the icon. Always text, never only a colour. */
function wordOf(summary: RoomSummary, t: TileStrings): string {
  switch (summary.state) {
    case "on":
      return t.on(summary.lightsOn);
    case "off":
      return t.off;
    case "attention":
      return summary.attention === "sensor" ? t.checkSensor : t.attention;
    case "alarm":
      return t.alarm;
    case "unavailable":
      return summary.notKnown ? t.notKnown : t.unavailable;
    case "loading":
      return t.loading;
    case "empty":
      return t.empty;
  }
}

/**
 * The sample room tile (task 0.6.5). A container with two sibling controls. The main control
 * covers the tile and opens the room page (the event `snugboard-navigate`); it shows the room
 * name, the temperature, the humidity and the state as an icon with a word. The lamp button switches
 * the lights of the room and nothing else: never a lock, a cover or an alarm panel. Everything
 * from the snapshot goes in as text.
 */
export class RoomTile extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    areaId: { attribute: "area-id" },
    language: {},
    compact: { type: Boolean, reflect: true },
    busy: { state: true },
    result: { state: true },
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare areaId: string;
  declare language: string;
  declare compact: boolean;
  /** A tap on the lamp is being carried out. A second tap does nothing until it is done. */
  declare busy: boolean;
  /** How the last tap on the lamp went. Null before the first tap and while one runs. */
  declare result: LampResult | null;
  /** Rises when the tile gets another room: the old room gets no more calls and its answers are dropped. */
  private lampRun = 0;
  /** Ends the message about the last tap. */
  private resultTimer: ReturnType<typeof setTimeout> | undefined;
  /** The width of the tile when the message was placed. */
  private placedWidth = 0;
  /** Stops watching the width. Set only while there is a message. */
  private stopWidth: (() => void) | undefined;

  constructor() {
    super();
    this.areaId = "";
    this.language = "en";
    this.compact = false;
    this.busy = false;
    this.result = null;
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has("areaId")) return;
    this.lampRun += 1;
    this.busy = false;
    this.showResult(null);
  }

  /**
   * A message (about the lamp, "Offline" or "Old data": the element with the class `moves`) stands
   * next to the room name, and moves under it when the name would get less than NAME_MIN_EM. Only a
   * measurement can tell: it depends on the width of the tile, the language and the font. It is done
   * at every update, and again when the width changes, but only while there is a message to place.
   */
  protected override updated(): void {
    this.place();
    if (this.renderRoot.querySelector(".moves") === null) this.stopWatching();
    else this.watchWidth();
  }

  private place(): void {
    const main = this.renderRoot.querySelector<HTMLElement>(".main");
    const name = this.renderRoot.querySelector<HTMLElement>(".name");
    if (main === null) return;
    main.classList.remove("below");
    this.placedWidth = this.getBoundingClientRect().width;
    if (name === null || this.renderRoot.querySelector(".moves") === null) return;
    const room = name.getBoundingClientRect().width;
    const size = Number.parseFloat(getComputedStyle(name).fontSize);
    main.classList.toggle("below", room < size * NAME_MIN_EM);
  }

  /**
   * Places the message again when the width of the tile changes (a rotated tablet, the sidebar of
   * Home Assistant, another column count). Width only: moving the message changes the height and
   * never the width, so this cannot loop. Without ResizeObserver the resize event of the window is
   * the best there is (as in ScreenController).
   */
  private watchWidth(): void {
    if (this.stopWidth !== undefined || !this.isConnected) return;
    const onWidth = () => {
      if (this.getBoundingClientRect().width !== this.placedWidth) this.place();
    };
    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(onWidth);
      observer.observe(this);
      this.stopWidth = () => observer.disconnect();
    } else {
      window.addEventListener("resize", onWidth);
      this.stopWidth = () => window.removeEventListener("resize", onWidth);
    }
  }

  private stopWatching(): void {
    this.stopWidth?.();
    this.stopWidth = undefined;
  }

  override disconnectedCallback(): void {
    this.stopWatching();
    this.showResult(null);
    super.disconnectedCallback();
  }

  /** Shows how the last tap went, for a while. An old message must not look like news. */
  private showResult(result: LampResult | null): void {
    clearTimeout(this.resultTimer);
    this.result = result;
    if (result === null) return;
    this.resultTimer = setTimeout(() => {
      this.result = null;
    }, LAMP_RESULT_MS);
  }

  static override styles = [
    baseStyles,
    focusStyles,
    iconStyles,
    stateStyles,
    nameStyles,
    css`
      /* The tile is a container with sibling controls: .main covers it and opens the room, .lamp
         switches the lights. Never a button inside a button. */
      :host {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
      }
      /* Both layers (.main and .top) lie in the one cell of this grid, so the tile grows with what is
         in them and never cuts it off. */
      .tile {
        position: relative;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        width: 100%;
        min-height: var(--sb-height-tile-tablet);
        margin: 0;
        background: var(--sb-surface-card);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .main {
        grid-row: 1;
        grid-column: 1;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-rows: minmax(min-content, 1fr) auto;
        width: 100%;
        min-width: 0;
        margin: 0;
        padding: var(--sb-space-4) var(--sb-space-5);
        background: transparent;
        color: inherit;
        border: 0;
        border-radius: inherit;
        font: inherit;
        /* A button does not inherit these by itself, and both layers must wrap alike. */
        letter-spacing: inherit;
        word-spacing: inherit;
        text-align: start;
        cursor: pointer;
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
      }
      :host([compact]) .tile {
        min-height: var(--sb-height-tile-phone);
      }
      :host([compact]) .main {
        padding: var(--sb-space-3);
      }
      .temp {
        flex: none;
        margin-right: var(--sb-space-2);
        white-space: nowrap;
        font-size: var(--sb-font-size-number-small);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
      }
      /* The state word and the lamp sit in the top right corner, over the main control. The word is
         about safety, so it is never cut: when it does not fit next to the temperature it goes to a
         row of its own, and wraps there. Two rows with the same content and the same rules keep the
         layers apart: .first in the main control holds the temperature and an invisible copy of the
         pill, .top holds an invisible copy of the temperature and the pill. */
      .first,
      .top {
        display: flex;
        flex-wrap: wrap;
        align-items: flex-start;
        justify-content: space-between;
        min-width: 0;
      }
      .first {
        grid-row: 1;
        grid-column: 1 / -1;
        align-self: start;
      }
      .top {
        grid-row: 1;
        grid-column: 1;
        align-self: start;
        position: relative;
        margin: var(--sb-space-4) var(--sb-space-5);
        pointer-events: none;
      }
      :host([compact]) .top {
        margin: var(--sb-space-3);
      }
      .ghost {
        visibility: hidden;
      }
      .ghost-bar {
        flex: none;
        width: var(--sb-space-7);
        margin-right: var(--sb-space-2);
      }
      .lamp {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: var(--sb-height-tap-min);
        min-height: var(--sb-height-tap-min);
        margin: 0;
        padding: 0;
        background: transparent;
        color: inherit;
        border: 0;
        border-radius: var(--sb-radius-card);
        font: inherit;
        /* A button does not inherit these by itself, and both layers must wrap alike. */
        letter-spacing: inherit;
        word-spacing: inherit;
        cursor: pointer;
        pointer-events: auto;
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
      }
      /* The pill keeps its place, height and width. A lamp button is 44 px tall, so it takes no height
         in the row (a negative margin) and reaches down from the top of the pill. */
      .lamp-pill {
        align-items: flex-start;
        margin-bottom: calc(var(--sb-height-tap-min) * -1);
        max-width: 100%;
      }
      /* The lamp icon (attention, alarm, unavailable) sits in the bottom right corner, in the row of the
         name and the humidity. The meta keeps room for its glyph, so a wide font only cuts the name:
         nothing can lie under the glyph. The 44 by 44 px target reaches over the padding of the tile. */
      .corner {
        position: absolute;
        right: var(--sb-space-5);
        bottom: var(--sb-space-4);
        display: flex;
      }
      :host([compact]) .corner {
        right: var(--sb-space-3);
        bottom: var(--sb-space-3);
      }
      .lamp-icon {
        flex: none;
        margin: calc((var(--sb-icon-size-medium) - var(--sb-height-tap-min)) / 2);
        color: var(--sb-text-secondary);
      }
      .has-corner .meta {
        margin-right: calc(var(--sb-icon-size-medium) + var(--sb-space-1));
      }
      .lamp-icon .sb-icon {
        --sb-icon-size: var(--sb-icon-size-medium);
      }
      .state-pill,
      .pill-space {
        display: inline-block;
        max-width: 100%;
        padding: var(--sb-space-1) var(--sb-space-2);
        border-radius: var(--sb-radius-card);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-strong);
        line-height: var(--sb-icon-size-small);
        text-align: start;
        overflow-wrap: break-word;
        word-break: break-word;
      }
      .pill-space {
        visibility: hidden;
      }
      .state-pill .sb-icon,
      .pill-space .sb-icon {
        --sb-icon-size: var(--sb-icon-size-small);
        display: inline-block;
        vertical-align: middle;
        margin-right: var(--sb-space-1);
      }
      .name {
        grid-row: 2;
        grid-column: 1;
        align-self: end;
        min-width: 0;
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
        /* A name is never cut: a long one wraps on as many rows as it needs and the tile grows. */
        overflow-wrap: break-word;
        word-break: break-word;
      }
      .meta {
        grid-row: 2;
        grid-column: 2;
        align-self: end;
        margin-left: var(--sb-space-2);
        font-size: var(--sb-font-size-meta);
        color: var(--sb-text-secondary);
        white-space: nowrap;
      }
      /* A message about the lamp that leaves too little room for the name (see updated()) goes to a row of
         its own under the name, and wraps there. */
      .below .name {
        grid-column: 1 / -1;
      }
      /* With the lamp icon in the corner the name still keeps clear of the glyph when it has the full row. */
      .has-corner .below .name {
        margin-right: calc(var(--sb-icon-size-medium) + var(--sb-space-1));
      }
      .below .meta {
        grid-row: 3;
        grid-column: 1 / -1;
        margin-left: 0;
        white-space: normal;
        overflow-wrap: break-word;
        word-break: break-word;
      }
      .meta .sb-icon {
        --sb-icon-size: var(--sb-icon-size-small);
        display: inline-block;
        vertical-align: middle;
      }
      .bar-temp {
        flex: none;
        margin-right: var(--sb-space-2);
        width: var(--sb-space-7);
        height: var(--sb-font-size-number-small);
      }
      .bar-name {
        grid-row: 2;
        grid-column: 1;
        align-self: end;
        width: 80%;
        height: var(--sb-font-size-row-title);
      }
      .sr-only {
        position: absolute;
        width: var(--sb-line-hairline);
        height: var(--sb-line-hairline);
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
      }
    `,
  ];

  /** Looking is always allowed: only a room that is still loading, or has no area, does not open. */
  private cannotOpen(summary: RoomSummary): boolean {
    return summary.state === "loading" || this.home?.areas.has(this.areaId) !== true;
  }

  private onOpen(summary: RoomSummary): void {
    if (this.cannotOpen(summary)) return;
    sendNavigate(this, { page: "room", areaId: this.areaId });
  }

  /** The lamp is a pill (on, off), an icon next to the pill (attention, alarm, unavailable), or absent. */
  private lampMode(summary: RoomSummary): "pill" | "icon" | "none" {
    if (switchableLights(summary).length + summary.lightsUnavailable === 0) return "none";
    if (summary.state === "loading" || summary.state === "empty") return "none";
    return summary.state === "on" || summary.state === "off" ? "pill" : "icon";
  }

  private lampBlocked(summary: RoomSummary): boolean {
    return (
      switchableLights(summary).length === 0 ||
      summary.connection !== "connected" ||
      // Connected again, but the new data has not arrived: never act on what the room was.
      summary.freshness !== "live"
    );
  }

  private async onLamp(): Promise<void> {
    const source = this.source;
    const summary = summariseRoom(this.home, this.areaId);
    if (this.busy || this.lampBlocked(summary) || source === undefined) return;
    const switchable = switchableLights(summary);
    if (switchable.length === 0) return;
    const service = summary.lightsOn > 0 ? "turn_off" : "turn_on";
    this.lampRun += 1;
    const run = this.lampRun;
    this.busy = true;
    this.showResult(null);
    const result = await switchLights(
      switchable,
      service,
      (action) => source.call(action),
      () =>
        run === this.lampRun &&
        this.home?.connection === "connected" &&
        this.home.freshness === "live",
    );
    if (run !== this.lampRun) return;
    this.busy = false;
    if (this.isConnected) this.showResult(result);
  }

  /**
   * What to say about the last tap. The tile has room for one thing, the worst: failed, then no
   * answer, then lights that got no call because they are unavailable. A screen reader hears all.
   */
  private outcome(summary: RoomSummary, short: boolean): string {
    const t = stringsFor(this.language);
    const result = this.result;
    if (result === null) return "";
    const { failed, unknown, total } = result;
    const parts: string[] = [];
    if (failed > 0 && failed === total) parts.push(t.failed);
    else if (failed > 0) parts.push((short ? t.failedSome : t.failedSomeLong)(failed, total));
    if (unknown > 0) parts.push(short ? t.noAnswer : t.noAnswerLong(unknown, total));
    if (summary.lightsUnavailable > 0) {
      parts.push(
        (short ? t.lightsUnavailable : t.lightsUnavailableLong)(summary.lightsUnavailable),
      );
    }
    return short ? (parts[0] ?? "") : parts.join(". ");
  }

  private temperature(summary: RoomSummary): string {
    if (summary.temperature === null) return "\u2013";
    return `${formatNumber(this.language, summary.temperature, 1)}${summary.kelvin ? "\u00a0K" : "\u00b0"}`;
  }

  /** Humidity or a status word, plain text. The live announcement is the status element below. */
  private meta(summary: RoomSummary): TemplateResult | typeof nothing {
    const t = stringsFor(this.language);
    if (summary.connection === "offline") {
      return html`<span class="meta moves">${firstIcon("unavailable")} ${t.offline}</span>`;
    }
    if (summary.freshness === "stale") {
      return html`<span class="meta moves">${firstIcon(NOTICE_ICONS.stale)} ${t.stale}</span>`;
    }
    if (this.busy) return html`<span class="meta moves lamp-message">${t.switching}</span>`;
    const outcome = this.outcome(summary, true);
    if (outcome !== "") return html`<span class="meta moves lamp-message">${outcome}</span>`;
    if (summary.humidity === null) return nothing;
    return html`<span class="sr-only">${t.humidity}</span>
      <span class="meta">${Math.round(summary.humidity)}%</span>`;
  }

  protected override render(): TemplateResult {
    const summary = summariseRoom(this.home, this.areaId);
    const t = stringsFor(this.language);
    const cue = STATE_CUES[summary.state];
    const word = wordOf(summary, t);
    const room = summary.name || t.unnamed;
    const blockedOpen = this.cannotOpen(summary);
    const lamp = this.lampMode(summary);
    const lit = summary.lightsOn > 0;
    const lampLabel =
      switchableLights(summary).length === 0
        ? t.noLights(room)
        : [
            lit ? t.lightsOff(room) : t.lightsOn(room),
            ...(summary.lightsUnavailable > 0
              ? [t.lightsUnavailableLong(summary.lightsUnavailable)]
              : []),
          ].join(", ");
    const lampOff = this.busy || this.lampBlocked(summary);
    // With the lamp icon in the corner the meta always exists, so that it keeps room for the glyph.
    const meta = this.meta(summary);
    const metaOrSpace =
      meta === nothing && lamp === "icon" ? html`<span class="meta"></span>` : meta;
    const pillContent = html`${cue.icon ? firstIcon(cue.icon) : nothing}${word}`;
    const pill = html`<span class="state-pill" title=${word}>${pillContent}</span>`;
    return html`<div class="tile${lamp === "icon" ? " has-corner" : ""}" data-state=${summary.state}>
      <button
        class="main"
        type="button"
        aria-disabled=${blockedOpen ? "true" : "false"}
        aria-busy=${summary.state === "loading" ? "true" : "false"}
        @click=${() => this.onOpen(summary)}
      >
        <!-- The name of this control comes from its content, in this order: the room, the state
             word, the temperature, then humidity or status. The grid places them. -->
        ${cue.skeleton ? html`<span class="bar bar-name" aria-hidden="true"></span>` : renderName(room, t.unnamed, "name")}
        <span class="sr-only">${word}</span>
        ${!cue.skeleton && summary.temperature === null ? html`<span class="sr-only">${t.noTemperature}</span>` : nothing}
        <span class="first">
          ${
            cue.skeleton
              ? html`<span class="bar bar-temp" aria-hidden="true"></span>`
              : html`<span class="temp" aria-hidden=${summary.temperature === null ? "true" : nothing}>${this.temperature(summary)}</span>`
          }
          <span class="pill-space" aria-hidden="true">${pillContent}</span>
        </span>
        ${metaOrSpace}
      </button>
      <!-- Siblings of the main control, so focus goes tile, then lamp. -->
      <span class="top">
        ${
          cue.skeleton
            ? html`<span class="ghost-bar" aria-hidden="true"></span>`
            : html`<span class="temp ghost" aria-hidden="true">${this.temperature(summary)}</span>`
        }
        ${
          lamp === "pill"
            ? html`<button
                class="lamp lamp-pill"
                type="button"
                aria-label=${`${word}, ${lampLabel}`}
                aria-busy=${this.busy ? "true" : "false"}
                aria-disabled=${lampOff ? "true" : "false"}
                @click=${() => this.onLamp()}
              >${pill}</button>`
            : pill
        }
      </span>
      ${
        lamp === "icon"
          ? html`<span class="corner">
              <button
                class="lamp lamp-icon"
                type="button"
                aria-label=${lampLabel}
                aria-busy=${this.busy ? "true" : "false"}
                aria-disabled=${lampOff ? "true" : "false"}
                @click=${() => this.onLamp()}
              >${firstIcon(lit ? "light-on" : "light")}</button>
            </span>`
          : nothing
      }
      <span class="sr-only" role="status">${this.busy ? t.switching : this.outcome(summary, false)}</span>
    </div>`;
  }
}

if (!customElements.get("snugboard-room-tile")) {
  customElements.define("snugboard-room-tile", RoomTile);
}
