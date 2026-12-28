import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { STATE_CUES, stateStyles } from "../design/states.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { icon, iconStyles } from "../icons/icons.ts";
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
 * The sample room tile (task 0.6.5). One button. It shows the room name, the temperature, the
 * humidity and the state as an icon with a word. One tap switches the lights of the room; it
 * never touches a lock, a cover or an alarm panel. Everything from the snapshot goes in as text.
 */
export class RoomTile extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    areaId: { attribute: "area-id" },
    language: {},
    compact: { type: Boolean, reflect: true },
    failed: { state: true },
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare areaId: string;
  declare language: string;
  declare compact: boolean;
  declare failed: boolean;

  constructor() {
    super();
    this.areaId = "";
    this.language = "en";
    this.compact = false;
    this.failed = false;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    iconStyles,
    stateStyles,
    css`
      .tile {
        display: grid;
        grid-template-areas: "temp pill" "foot foot";
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-rows: minmax(0, 1fr) auto;
        width: 100%;
        height: var(--sb-height-tile-tablet);
        margin: 0;
        padding: var(--sb-space-4) var(--sb-space-5);
        background: var(--sb-surface-card);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
        font: inherit;
        text-align: start;
        cursor: pointer;
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
      }
      :host([compact]) .tile {
        height: var(--sb-height-tile-phone);
        padding: var(--sb-space-3);
      }
      .temp {
        grid-area: temp;
        align-self: start;
        font-size: var(--sb-font-size-number-small);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
      }
      .pill {
        grid-area: pill;
        align-self: start;
        max-width: 100%;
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
      .foot {
        grid-area: foot;
        align-self: end;
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        min-width: 0;
      }
      .name {
        flex: 1 1 auto;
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
        flex: none;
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
        grid-area: temp;
        align-self: start;
        width: var(--sb-space-7);
        height: var(--sb-font-size-number-small);
      }
      .bar-name {
        grid-area: foot;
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

  private async onClick(summary: RoomSummary): Promise<void> {
    const switchable = switchableLights(summary);
    const blocked =
      summary.state === "loading" ||
      summary.state === "empty" ||
      summary.state === "unavailable" ||
      summary.connection !== "connected" ||
      switchable.length === 0 ||
      this.source === undefined;
    if (blocked || this.source === undefined) return;
    const service = summary.lightsOn > 0 ? "turn_off" : "turn_on";
    this.failed = false;
    try {
      for (const entityId of switchable) await this.source.call({ entityId, service });
    } catch {
      this.failed = true;
    }
  }

  private temperature(summary: RoomSummary): string {
    if (summary.temperature === null) return "\u2013";
    const text = new Intl.NumberFormat(this.language, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(summary.temperature);
    return `${text}\u00b0`;
  }

  private meta(summary: RoomSummary, t: TileStrings): TemplateResult | typeof nothing {
    if (this.failed) return html`<span class="meta" role="status">${t.failed}</span>`;
    if (summary.connection === "offline") {
      return html`<span class="meta" role="status">${icon("unavailable")} ${t.offline}</span>`;
    }
    if (summary.freshness === "stale") {
      return html`<span class="meta" role="status">${t.stale}</span>`;
    }
    if (summary.humidity === null) return nothing;
    return html`<span class="meta">${Math.round(summary.humidity)}%</span>`;
  }

  protected override render(): TemplateResult {
    const summary = summariseRoom(this.home, this.areaId);
    const t = stringsFor(this.language);
    const cue = STATE_CUES[summary.state];
    const word = wordOf(summary, t);
    const inert =
      summary.state === "loading" ||
      summary.state === "empty" ||
      summary.state === "unavailable" ||
      switchableLights(summary).length === 0 ||
      summary.connection !== "connected";
    return html`<button
      class="tile"
      type="button"
      data-state=${summary.state}
      aria-disabled=${inert ? "true" : "false"}
      aria-busy=${summary.state === "loading" ? "true" : "false"}
      @click=${() => this.onClick(summary)}
    >
      <span class="foot">
        ${cue.skeleton ? nothing : html`<span class="name" dir="auto">${summary.name || t.unnamed}</span>`}
        ${this.meta(summary, t)}
      </span>
      ${cue.skeleton ? html`<span class="bar bar-name" aria-hidden="true"></span>` : nothing}
      <!-- DOM order is the reading order: name and humidity, then temperature, then the state. -->
      ${
        cue.skeleton
          ? html`<span class="bar bar-temp" aria-hidden="true"></span>`
          : html`<span class="temp">${this.temperature(summary)}</span>`
      }
      <span class="pill">
        <span class="state-pill" title=${word}>${cue.icon ? icon(cue.icon) : nothing}${word}</span>
      </span>
    </button>`;
  }
}

if (!customElements.get("snugboard-room-tile")) {
  customElements.define("snugboard-room-tile", RoomTile);
}
