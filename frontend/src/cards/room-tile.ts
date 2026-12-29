import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { STATE_CUES, stateStyles } from "../design/states.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { icon, iconStyles } from "../icons/icons.ts";
import { type LampResult, switchLights } from "./lamps.ts";
import { sendNavigate } from "./navigate.ts";
import { type RoomSummary, summariseRoom, switchableLights } from "./room-state.ts";
import { stringsFor, type TileStrings } from "./strings.ts";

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
      return t.unavailable;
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
  /** Rises when the tile gets another room, so an answer for the old room is dropped. */
  private lampRun = 0;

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
    this.result = null;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    iconStyles,
    stateStyles,
    css`
      /* The tile is a container with sibling controls: .main covers it and opens the room, .lamp
         switches the lights. Never a button inside a button. */
      .tile {
        position: relative;
        width: 100%;
        height: var(--sb-height-tile-tablet);
        margin: 0;
        background: var(--sb-surface-card);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .main {
        position: absolute;
        top: 0;
        right: 0;
        bottom: 0;
        left: 0;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-rows: minmax(0, 1fr) auto;
        margin: 0;
        padding: var(--sb-space-4) var(--sb-space-5);
        background: transparent;
        color: inherit;
        border: 0;
        border-radius: inherit;
        font: inherit;
        text-align: start;
        cursor: pointer;
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
      }
      :host([compact]) .tile {
        height: var(--sb-height-tile-phone);
      }
      :host([compact]) .main {
        padding: var(--sb-space-3);
      }
      .temp {
        grid-row: 1;
        grid-column: 1 / -1;
        align-self: start;
        font-size: var(--sb-font-size-number-small);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
      }
      /* The state word and the lamp sit in the top right corner, over the main control. The row spans
         the padding box and starts with an invisible copy of the temperature, so the pill can only
         use what is left of the row: a long word is cut with an ellipsis, whatever the font, and the
         temperature is never covered. */
      .top {
        position: absolute;
        top: var(--sb-space-4);
        right: var(--sb-space-5);
        left: var(--sb-space-5);
        display: flex;
        align-items: flex-start;
        justify-content: flex-end;
        pointer-events: none;
      }
      :host([compact]) .top {
        top: var(--sb-space-3);
        right: var(--sb-space-3);
        left: var(--sb-space-3);
      }
      .ghost {
        flex: none;
        visibility: hidden;
        margin-right: var(--sb-space-2);
        font-size: var(--sb-font-size-number-small);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
        white-space: nowrap;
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
        min-width: 0;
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
      .state-pill {
        display: inline-block;
        max-width: 100%;
        padding: var(--sb-space-1) var(--sb-space-2);
        border-radius: var(--sb-radius-card);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-strong);
        line-height: var(--sb-icon-size-small);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .state-pill .sb-icon {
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
        overflow-wrap: break-word;
        word-break: break-word;
        overflow: hidden;
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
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
      .meta .sb-icon {
        --sb-icon-size: var(--sb-icon-size-small);
        display: inline-block;
        vertical-align: middle;
      }
      .bar-temp {
        grid-row: 1;
        grid-column: 1;
        align-self: start;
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
    if (switchableLights(summary).length === 0) return "none";
    if (summary.state === "loading" || summary.state === "empty") return "none";
    return summary.state === "on" || summary.state === "off" ? "pill" : "icon";
  }

  private lampBlocked(summary: RoomSummary): boolean {
    return (
      summary.state === "unavailable" ||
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
    this.result = null;
    const result = await switchLights(
      switchable,
      service,
      (action) => source.call(action),
      () => this.home?.connection === "connected" && this.home.freshness === "live",
    );
    if (run !== this.lampRun) return;
    this.busy = false;
    this.result = result;
  }

  /** What went wrong with the last tap: nothing, all lights, or some of them. */
  private failure(short: boolean): string {
    const t = stringsFor(this.language);
    const result = this.result;
    if (result === null || result.failed === 0) return "";
    if (result.failed === result.total) return t.failed;
    return short
      ? t.failedSome(result.failed, result.total)
      : t.failedSomeLong(result.failed, result.total);
  }

  private temperature(summary: RoomSummary): string {
    if (summary.temperature === null) return "\u2013";
    const text = new Intl.NumberFormat(this.language, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(summary.temperature);
    return `${text}\u00b0`;
  }

  /** Humidity or a status word, plain text. The live announcement is the status element below. */
  private meta(summary: RoomSummary): TemplateResult | typeof nothing {
    const t = stringsFor(this.language);
    if (summary.connection === "offline") {
      return html`<span class="meta">${icon("unavailable")} ${t.offline}</span>`;
    }
    if (summary.freshness === "stale") return html`<span class="meta">${t.stale}</span>`;
    if (this.busy) return html`<span class="meta">${t.switching}</span>`;
    const failure = this.failure(true);
    if (failure !== "") return html`<span class="meta">${failure}</span>`;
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
    const lampLabel = lit ? t.lightsOff(room) : t.lightsOn(room);
    const lampOff = this.busy || this.lampBlocked(summary);
    // With the lamp icon in the corner the meta always exists, so that it keeps room for the glyph.
    const meta = this.meta(summary);
    const metaOrSpace =
      meta === nothing && lamp === "icon" ? html`<span class="meta"></span>` : meta;
    const pill = html`<span class="state-pill" title=${word}>${cue.icon ? icon(cue.icon) : nothing}${word}</span>`;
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
        ${cue.skeleton ? html`<span class="bar bar-name" aria-hidden="true"></span>` : html`<span class="name" dir="auto">${room}</span>`}
        <span class="sr-only">${word}</span>
        ${
          cue.skeleton
            ? html`<span class="bar bar-temp" aria-hidden="true"></span>`
            : summary.temperature === null
              ? html`<span class="sr-only">${t.noTemperature}</span>
                  <span class="temp" aria-hidden="true">${this.temperature(summary)}</span>`
              : html`<span class="temp">${this.temperature(summary)}</span>`
        }
        ${metaOrSpace}
      </button>
      <!-- Siblings of the main control, so focus goes tile, then lamp. -->
      <span class="top">
        ${
          cue.skeleton
            ? html`<span class="ghost-bar" aria-hidden="true"></span>`
            : html`<span class="ghost" aria-hidden="true">${this.temperature(summary)}</span>`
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
              >${icon(lit ? "light-on" : "light")}</button>
            </span>`
          : nothing
      }
      <span class="sr-only" role="status">${this.busy ? t.switching : this.failure(false)}</span>
    </div>`;
  }
}

if (!customElements.get("snugboard-room-tile")) {
  customElements.define("snugboard-room-tile", RoomTile);
}
