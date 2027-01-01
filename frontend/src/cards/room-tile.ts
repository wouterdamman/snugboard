import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { STATE_ICONS, stateStyles } from "../design/states.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { formatNumber } from "../i18n/format.ts";
import { firstIcon, iconStyles } from "../icons/first.ts";
import { nameStyles, renderName } from "./base/text.ts";
import { LAMP_RESULT_MS, type LampResult, switchLights } from "./lamps.ts";
import { sendNavigate } from "./navigate.ts";
import { type RoomSummary, summariseRoom, switchableLights } from "./room-state.ts";
import { stringsFor, type TileStrings } from "./strings.ts";

/** The word of a sign that has none, for a screen reader. */
const wordOfSign = (word: string) => html`<span class="sr-only">${word}</span>`;
/** A sign with its word next to it, as one thing. */
const unit = (sign: unknown, word: string) => html`<span class="unit">${sign}${word}</span>`;
/** What stands in a tile while the room is loading. */
const bar = (kind: string) => html`<span class="bar ${kind}" aria-hidden="true"></span>`;
const DOT = html`<span class="dot" aria-hidden="true"></span>`;

/** The words next to the icon. Always text, never only a colour. */
function wordOf(summary: RoomSummary, t: TileStrings): string {
  switch (summary.state) {
    case "on":
      return t.on(summary.lightsOn);
    case "off":
      return t.off;
    case "attention":
      return summary.attention === "sensor"
        ? t.checkSensor
        : summary.attention === "look"
          ? t.look
          : t.attention;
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

  override disconnectedCallback(): void {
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
        /* Room for three lines, so tiles next to each other stay in line when one of them needs them. */
        min-height: calc(var(--sb-height-tile-tablet) + var(--sb-space-2));
        margin: 0;
        background: var(--sb-surface-card);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
        /* The space between the edge and what is in the tile: every layer has the same. */
        --up: var(--sb-space-4);
        --aside: var(--sb-space-5);
        --sb-icon-size: var(--sb-icon-size-small);
      }
      .main,
      .lamp {
        margin: 0;
        background: transparent;
        color: inherit;
        border: 0;
        font: inherit;
        /* A button does not inherit these by itself, and both layers must wrap alike. */
        letter-spacing: inherit;
        word-spacing: inherit;
        cursor: pointer;
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
      }
      .main {
        grid-area: 1 / 1;
        display: flex;
        flex-wrap: wrap;
        align-content: space-between;
        width: 100%;
        min-width: 0;
        padding: var(--up) var(--aside);
        border-radius: inherit;
        text-align: start;
      }
      :host([compact]) .tile {
        min-height: var(--sb-height-tile-phone);
        --up: var(--sb-space-3);
        --aside: var(--sb-space-3);
      }
      /* Half the width of a phone: the name can have the state above it and the humidity under it. */
      :host([compact]) .name {
        margin-top: var(--sb-space-1);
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
        /* On top, although the name comes first for a screen reader. */
        order: -1;
        flex: 0 0 100%;
        align-self: flex-start;
      }
      .top {
        grid-area: 1 / 1;
        align-self: start;
        position: relative;
        margin: var(--up) var(--aside);
        pointer-events: none;
      }
      .ghost {
        visibility: hidden;
      }
      .ghost-bar,
      .bar-temp {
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
        padding: 0;
        border-radius: var(--sb-radius-card);
        /* KeepPlace says none for a moment. */
        pointer-events: var(--press, auto);
      }
      /* The pill keeps its place, height and width. A lamp button is 44 px tall, so it takes no height
         in the row (a negative margin) and reaches down from the top of the pill. */
      .lamp-pill {
        align-items: flex-start;
        justify-content: flex-end;
        margin-bottom: calc(var(--sb-height-tap-min) * -1);
        max-width: 100%;
      }
      /* The lamp icon (attention, alarm, unavailable) sits in the bottom right corner, in the row of the
         name and the humidity. The meta keeps room for its glyph, so a wide font only cuts the name:
         nothing can lie under the glyph. The 44 by 44 px target reaches over the padding of the tile. */
      .corner {
        position: absolute;
        right: var(--aside);
        bottom: var(--up);
        display: flex;
      }
      .lamp-icon {
        flex: none;
        margin: calc((var(--sb-icon-size-medium) - var(--sb-height-tap-min)) / 2);
        color: var(--sb-text-secondary);
      }
      .lamp-icon[data-lit] {
        color: var(--sb-accent-text);
      }
      /* The pill and the dot of a room that is in use, side by side in the corner. */
      .signs {
        display: inline-flex;
        align-items: flex-start;
        max-width: 100%;
        min-width: 0;
      }
      .dot {
        flex: none;
        width: var(--sb-space-2);
        height: var(--sb-space-2);
        margin: var(--sb-space-2) var(--sb-space-1) 0 var(--sb-space-2);
        background: var(--sb-text-primary);
        border-radius: var(--sb-radius-round);
        box-shadow: 0 0 0 var(--sb-space-1) var(--sb-halo);
      }
      .signs > .sb-icon {
        margin: var(--sb-space-1) 0 0 var(--sb-space-1);
      }
      .lamp-icon .sb-icon {
        --sb-icon-size: var(--sb-icon-size-medium);
      }
      .state-pill,
      .pill-space {
        display: inline-block;
        max-width: 100%;
        padding: var(--sb-space-1) var(--side, var(--sb-space-2));
        border-radius: var(--sb-radius-card);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-strong);
        line-height: var(--sb-icon-size-small);
        text-align: start;
        overflow-wrap: break-word;
        word-break: break-word;
      }
      .state-pill .sb-icon,
      .pill-space .sb-icon {
        margin-right: var(--sb-space-1);
      }
      .name {
        flex: 0 1 auto;
        align-self: flex-end;
        max-width: 100%;
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
        /* A name is never cut: a long one wraps on as many rows as it needs and the tile grows. Only a
           word that is wider than the tile is broken. */
        overflow-wrap: break-word;
        word-break: normal;
      }
      /* Next to the name when both fit, else on a row of its own under it, and it wraps there. */
      .meta {
        flex: 0 1 auto;
        align-self: flex-end;
        max-width: 100%;
        margin-left: auto;
        padding-left: var(--sb-space-2);
        font-size: var(--sb-font-size-meta);
        color: var(--sb-text-secondary);
        overflow-wrap: break-word;
      }
      .has-corner .meta {
        min-height: var(--sb-icon-size-medium);
        line-height: var(--sb-icon-size-medium);
        margin-right: calc(var(--sb-icon-size-medium) + var(--sb-space-1));
      }
      .state-pill .sb-icon,
      .pill-space .sb-icon,
      .meta .sb-icon {
        display: inline-block;
        vertical-align: middle;
      }
      .bar-temp {
        height: var(--sb-font-size-number-small);
      }
      .bar-name {
        align-self: flex-end;
        width: 80%;
        height: var(--sb-font-size-row-title);
      }
      /* "Words next to signs": each sign with its word, on a line of their own under the name. The name
         comes right after the first line, so it has the same place on every tile. */
      .worded .main {
        align-content: flex-start;
      }
      .worded .first {
        min-height: calc(var(--sb-font-size-number-small) + var(--sb-space-5));
      }
      .worded .name {
        flex-basis: 100%;
      }
      /* The space between two of them is a real one, so it is gone at the end of a line. */
      .worded .meta {
        margin-left: 0;
        padding-left: 0;
        line-height: normal;
        word-spacing: var(--sb-space-3);
      }
      .unit {
        display: inline-flex;
        align-items: center;
        vertical-align: top;
        margin-top: var(--sb-space-1);
        word-spacing: normal;
      }
      .unit > * {
        margin: 0 var(--sb-space-1) 0 0;
      }
      /* The lamp in those rows. Its button may not be in the button of the tile, so a layer that nobody
         sees repeats the rows, and has the button over that same place. */
      .over {
        visibility: hidden;
        pointer-events: none;
      }
      .over .unit {
        position: relative;
      }
      .over .lamp {
        visibility: visible;
        position: absolute;
        top: 50%;
        left: calc(var(--sb-space-2) * -1);
        right: 0;
        margin: calc(var(--sb-height-tap-min) / -2) 0 0;
      }
      .unit .dot {
        margin: 0 var(--sb-space-2) 0 var(--sb-space-1);
      }
    `,
  ];

  /** Looking is always allowed: only a room that is still loading, or has no area, does not open. */
  private cannotOpen(summary: RoomSummary): boolean {
    return summary.state === "loading" || this.home?.areas.has(this.areaId) !== true;
  }

  protected onOpen(summary: RoomSummary): void {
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

  protected async onLamp(): Promise<void> {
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
    // A dash for a sensor that says nothing. A room without one has nothing to say.
    if (summary.temperature === null) return summary.thermometer ? "\u2013" : "";
    return `${formatNumber(this.language, summary.temperature, 1)}${summary.kelvin ? "\u00a0K" : "\u00b0"}`;
  }

  /** Humidity or a status word, plain text. The live announcement is the status element below. */
  private meta(summary: RoomSummary, worded: unknown): TemplateResult | typeof nothing {
    const t = stringsFor(this.language);
    if (summary.connection === "offline") return html`${firstIcon("unavailable")} ${t.offline}`;
    if (summary.freshness === "stale") return html`${firstIcon("stale")} ${t.stale}`;
    const message = this.busy ? t.switching : this.outcome(summary, true);
    if (message !== "") return html`<span class="lamp-message">${message}</span>`;
    if (summary.humidity === null) return nothing;
    const icon = firstIcon("humidity");
    const value = `${Math.round(summary.humidity)}%`;
    return worded
      ? unit(icon, `${t.humidity} ${value}`)
      : html`${wordOfSign(t.humidity)}${icon} ${value}`;
  }

  protected override render(): TemplateResult {
    const summary = summariseRoom(this.home, this.areaId);
    const t = stringsFor(this.language);
    const bars = summary.state === "loading";
    const lamp = this.lampMode(summary);
    // Nothing is off in a room without a lamp: such a tile has no word and no lamp (decision 0027).
    const word = summary.state === "off" && lamp === "none" ? "" : wordOf(summary, t);
    const room = summary.name || t.unnamed;
    const blockedOpen = this.cannotOpen(summary);
    const lit = summary.lightsOn > 0;
    // On old data a lamp that was on is not drawn as lit: nobody knows whether it still is.
    const old = summary.connection !== "connected" || summary.freshness !== "live";
    const look = summary.state === "on" && old ? "off" : summary.state;
    const lampLabel =
      switchableLights(summary).length === 0
        ? t.noLights(room)
        : [
            // Next to a sign the lamp is an icon, so the name says how many are on.
            ...(lamp === "icon" ? [lit ? t.on(summary.lightsOn) : t.off] : []),
            lit ? t.lightsOff(room) : t.lightsOn(room),
            ...(summary.someAsk ? [t.exceptAsking] : []),
            ...(summary.lightsUnavailable > 0
              ? [t.lightsUnavailableLong(summary.lightsUnavailable)]
              : []),
          ].join(", ");
    // With the lamp icon in the corner the meta always exists, so that it keeps room for the glyph.
    const worded = this.home?.settings?.look.wishes.includes("extra_labels");
    const meta = this.meta(summary, worded);
    const pillOf = (kind: string) =>
      word === ""
        ? nothing
        : html`<span class=${kind} title=${word}>${firstIcon(STATE_ICONS[summary.state])}${word}</span>`;
    // The ring is a colour, so each reason for it has a sign too: a word or a lamp for lights, a triangle
    // for media, and the dot for a sensor and for whatever else a person chose.
    const used =
      summary.motion ||
      (summary.inUse && !summary.playing && !(lit && (lamp !== "none" || summary.state === "on")));
    const sign = worded ? unit : (its: unknown, _word: string) => its;
    const lampButton = (kind: "lamp-pill" | "lamp-icon", label: string, inside: unknown) =>
      html`<button
        class="lamp ${kind}"
        ?data-lit=${lit && !old}
        type="button"
        aria-label=${label}
        aria-busy=${this.busy}
        aria-disabled=${this.busy || this.lampBlocked(summary)}
        @click=${() => this.onLamp()}
      >${inside}</button>`;
    const lampIcon = lamp === "icon" ? firstIcon(lit ? "light-on" : "light") : nothing;
    const signs = html`${summary.playing ? sign(firstIcon("play"), t.playing) : nothing} ${used ? sign(DOT, t.inUse) : nothing}`;
    const lone = worded ? nothing : signs;
    const pill = pillOf("state-pill");
    const lampWord = lit
      ? t.on(summary.lightsOn)
      : switchableLights(summary).length === 0
        ? t.lightsUnavailable(summary.lightsUnavailable)
        : t.off;
    const lampUnit = (over: boolean) =>
      lamp === "icon"
        ? html`<span class="unit" aria-hidden=${over ? nothing : "true"}>${lampIcon}${lampWord}${over ? lampButton("lamp-icon", lampLabel, nothing) : nothing}</span>`
        : nothing;
    // The name of the main control comes from its content, in this order: the room, the state word, the
    // temperature, then humidity or status. The lamp is its sibling, so focus goes tile, then lamp.
    const rows = (
      over: boolean,
    ) => html`${bars ? bar("bar-name") : renderName(room, t.unnamed, "name")}
        ${word === "" ? nothing : wordOfSign(word)}
        ${worded ? nothing : html`${used ? wordOfSign(t.inUse) : nothing} ${summary.playing ? wordOfSign(t.playing) : nothing}`}
        ${!bars && summary.thermometer && summary.temperature === null ? wordOfSign(t.noTemperature) : nothing}
        <span class="first">
          ${
            bars
              ? bar("bar-temp")
              : html`<span class="temp" aria-hidden=${summary.temperature === null ? "true" : nothing}>${this.temperature(summary)}</span>`
          }
          <span class="signs ghost" aria-hidden="true">${pillOf("pill-space")}${lone}</span>
        </span>
        ${meta === nothing && lamp !== "icon" && !worded ? nothing : html`<span class="meta">${worded ? html`${signs} ${lampUnit(over)}` : nothing} ${meta}</span>`}`;
    return html`<div class="tile${lamp === "icon" && !worded ? " has-corner" : ""}${worded ? " worded" : ""}" data-state=${look} ?data-in-use=${summary.inUse} ?data-old=${old}>
      <button
        class="main"
        type="button"
        aria-disabled=${blockedOpen}
        aria-busy=${bars}
        @click=${() => this.onOpen(summary)}
      >
        ${rows(false)}
      </button>
      <span class="top">
        ${
          bars
            ? html`<span class="ghost-bar" aria-hidden="true"></span>`
            : html`<span class="temp ghost" aria-hidden="true">${this.temperature(summary)}</span>`
        }
        <span class="signs">${
          lamp === "pill" ? lampButton("lamp-pill", `${word}, ${lampLabel}`, pill) : pill
        }${lone}</span>
      </span>
      ${
        lamp === "icon"
          ? worded
            ? html`<span class="main over">${rows(true)}</span>`
            : html`<span class="corner">${lampButton("lamp-icon", lampLabel, lampIcon)}</span>`
          : nothing
      }
      <span class="sr-only" role="status">${this.busy ? t.switching : this.outcome(summary, false)}</span>
    </div>`;
  }
}

if (!customElements.get("snugboard-room-tile")) {
  customElements.define("snugboard-room-tile", RoomTile);
}
