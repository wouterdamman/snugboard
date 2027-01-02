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

/** What somebody sees. The button that covers the tile says it all, so a screen reader skips it here. */
export const quiet = (kind: string, inside: unknown) =>
  html`<span class=${kind} aria-hidden="true">${inside}</span>`;
/** What stands in a tile while the room is loading. */
export const bar = (kind: string) => quiet(`bar ${kind}`, nothing);
export const DOT = quiet("dot", nothing);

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

  /** Gives the button of this room the focus. False: this is another room. */
  focusRoom(id: string): boolean {
    if (id !== this.areaId) return false;
    void this.updateComplete.then(() =>
      this.renderRoot.querySelector<HTMLElement>(".main")?.focus(),
    );
    return true;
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
      .tile {
        position: relative;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        width: 100%;
        min-width: 0;
        min-height: calc(var(--sb-height-tile-tablet) + var(--sb-space-2));
        padding: var(--sb-space-4);
        background: var(--sb-surface-card);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
        --sb-icon-size: var(--sb-icon-size-small);
        /* One line of the name, of the signs and of the humidity: they stand level. */
        --row: calc(var(--sb-font-size-row-title) * 1.3);
        /* As a flex-basis: nothing in a wide tile, far more than there is in a narrow one. So all tiles of
           one width break their lines at the same place, whatever is in them. */
        --turn: calc((var(--signs) * 2.25 + var(--sb-font-size-row-title) * 4.5 - 100%) * 999);
        /* The place of three signs. */
        --signs: calc(var(--sb-space-2) * 9);
      }
      :host([compact]) .tile {
        min-height: var(--sb-height-tile-phone);
        padding: var(--sb-space-3);
        --edge: calc(var(--sb-space-1) * 1.5);
      }
      .main,
      .lamp {
        margin: 0;
        padding: 0;
        background: transparent;
        color: inherit;
        border: 0;
        font: inherit;
        cursor: pointer;
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
      }
      .main {
        position: absolute;
        top: 0;
        right: 0;
        bottom: 0;
        left: 0;
        border-radius: inherit;
      }
      /* What is seen lies over the button of the tile and lets a tap through, except on the lamp. */
      .top,
      .low {
        position: relative;
        display: flex;
        flex-wrap: wrap;
        min-width: 0;
        pointer-events: none;
      }
      /* The temperature left and the pill right, on one line. The pill is about safety, so it is never
         cut: only when they do not fit it goes under the temperature, still at the right. The basis does
         that for every tile of one width at once, where the text is too large for most of them. */
      .top {
        align-items: flex-start;
        margin-top: calc(var(--sb-space-2) * -1);
      }
      .top > * {
        max-width: 100%;
        margin-top: var(--sb-space-2);
      }
      /* Half the width of a phone: the name can have the state above it and the humidity under it. */
      :host([compact]) .name {
        margin-top: var(--sb-space-1);
      }
      .temp {
        flex: 0 1 calc((var(--sb-font-size-number-small) * 5.05 - 100%) * 999);
        margin-right: var(--sb-space-2);
        white-space: nowrap;
        font-size: var(--sb-font-size-number-small);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
        line-height: 1;
      }
      .pill {
        margin-left: auto;
      }
      .lamp {
        display: flex;
        align-items: center;
        min-width: var(--sb-height-tap-min);
        min-height: var(--sb-height-tap-min);
        border-radius: var(--sb-radius-card);
        /* KeepPlace says none for a moment. */
        pointer-events: var(--press, auto);
      }
      /* The button is 44 px tall and reaches down from the pill, which keeps its own place and height. */
      .lamp.pill {
        align-items: flex-start;
        justify-content: flex-end;
        padding-bottom: var(--sb-space-6);
        margin-bottom: calc(var(--sb-space-6) * -1);
      }
      .state-pill {
        display: flex;
        align-items: center;
        max-width: 100%;
        padding: var(--sb-space-1) var(--side, var(--edge, var(--sb-space-2)));
        border-radius: var(--sb-radius-card);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-strong);
        line-height: 1.25;
        text-align: start;
        overflow-wrap: break-word;
        word-break: break-word;
      }
      .meta .sb-icon {
        display: inline-block;
        vertical-align: middle;
      }
      /* The sign never makes the pill higher, also beside small text. */
      .state-pill .sb-icon {
        margin: calc(var(--sb-space-1) * -1) var(--sb-space-1) calc(var(--sb-space-1) * -1) 0;
      }
      /* The name, its signs and the humidity. In a narrow tile the humidity has a line of its own, which
         is there on every tile, so the names of a row stand at one height. */
      .low {
        align-items: flex-end;
        margin: var(--sb-space-2) 0 0 calc(var(--sb-space-2) * -1);
        /* The button of a lamp sign is higher than its line. It ends 1 px under the pill: a press on a
           warning opens the room. With large text this is less than nothing, and then it is nothing. */
        padding-top: calc(
          (var(--sb-height-tap-min) - var(--row)) / 2 - var(--sb-space-2) + var(--sb-line-hairline)
        );
        line-height: var(--row);
      }
      .low > * {
        max-width: calc(100% - var(--sb-space-2));
        min-height: var(--row);
        margin-left: var(--sb-space-2);
      }
      /* A name is never cut: a long one wraps and the tile grows. Signs that leave no room for its
         longest word go down to the line of the humidity. */
      .who {
        flex: 1 1 calc(var(--signs) + var(--sb-line-hairline) * 2);
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
      }
      .name {
        overflow-wrap: break-word;
        word-break: normal;
      }
      .meta {
        font-size: var(--sb-font-size-meta);
        color: var(--sb-text-secondary);
        overflow-wrap: break-word;
      }
      .damp {
        flex: 0 1 var(--turn);
        max-width: calc(100% - var(--signs) - var(--sb-space-2) - var(--sb-line-hairline));
        min-width: max-content;
        white-space: nowrap;
      }
      .damp:empty {
        margin-left: 0;
      }
      .say {
        flex: 1 1 var(--turn);
        text-align: end;
      }
      .signs {
        display: flex;
        flex: none;
        align-items: center;
        height: var(--row);
      }
      .low > .signs {
        margin: 0;
      }
      .signs > * {
        margin-left: var(--sb-space-2);
      }
      .dot {
        flex: none;
        width: var(--sb-space-4);
        height: var(--sb-space-4);
        background: var(--sb-text-primary);
        background-clip: padding-box;
        border: var(--sb-space-1) solid var(--sb-halo);
        border-radius: var(--sb-radius-round);
      }
      .lamp-icon {
        --reach: calc((var(--sb-height-tap-min) - var(--sb-icon-size-small)) / -2);
        flex: none;
        justify-content: center;
        margin-right: var(--reach);
        margin-left: calc(var(--sb-space-2) + var(--reach));
        color: var(--sb-text-secondary);
      }
      .lamp-icon[data-lit] {
        color: var(--sb-accent-text);
      }
      .bar-temp {
        width: var(--sb-space-7);
        height: var(--sb-font-size-number-small);
      }
      .bar-name {
        display: block;
        width: 80%;
        height: var(--sb-font-size-row-title);
      }
      /* "Words next to signs": each sign with its word, on lines of their own under the name. The name
         comes right after the first lines, so it has the same place on every tile: .strut keeps the
         room for a pill under the temperature, in a tile where that can be needed. */
      .head {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
      }
      .head > * {
        grid-area: 1 / 1;
      }
      .strut {
        display: flex;
        flex-wrap: wrap;
      }
      .strut::before,
      .strut::after {
        content: "";
        flex: 1 0 var(--turn);
        max-width: 100%;
        height: var(--sb-font-size-number-small);
      }
      .strut::after {
        flex-basis: var(--sb-line-hairline);
        height: calc(var(--sb-font-size-meta) * 1.25 + var(--sb-space-4));
      }
      .worded {
        justify-content: flex-start;
      }
      .worded .who {
        flex-basis: 100%;
      }
      .low > .words {
        display: flex;
        flex: 0 0 100%;
        flex-wrap: wrap;
        min-width: 0;
        max-width: none;
        margin: var(--sb-space-1) 0 0;
      }
      .unit {
        display: flex;
        align-items: center;
        min-width: 0;
        margin: var(--sb-space-1) 0 0 var(--sb-space-2);
      }
      .unit > span {
        min-width: 0;
      }
      .unit > .sb-icon,
      .unit > .dot {
        margin-right: var(--sb-space-1);
      }
      .lamp.unit {
        padding: var(--sb-space-3) var(--sb-space-2);
        margin: calc(var(--sb-space-2) * -1) calc(var(--sb-space-2) * -1) calc(var(--sb-space-3) * -1) 0;
        text-align: start;
      }
    `,
  ];

  /** Looking is always allowed: only a room that is still loading, or has no area, does not open. */
  private cannotOpen(summary: RoomSummary): boolean {
    return summary.state === "loading" || this.home?.areas.has(this.areaId) !== true;
  }

  protected onOpen(summary: RoomSummary): void {
    if (this.cannotOpen(summary)) return;
    sendNavigate(this, { page: "room", id: this.areaId });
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

  /** A status word instead of the humidity, with its icon. The live announcement is the status element. */
  private news(summary: RoomSummary): readonly [glyph: unknown, word: string] {
    const t = stringsFor(this.language);
    if (summary.connection === "offline") return [firstIcon("unavailable"), t.offline];
    if (summary.freshness === "stale") return [firstIcon("stale"), t.stale];
    return [nothing, this.busy ? t.switching : this.outcome(summary, true)];
  }

  /** Everything that the tile says about the room, for this form and for the small one (modules/small-tile.ts). */
  protected facts() {
    const summary = summariseRoom(this.home, this.areaId);
    const t = stringsFor(this.language);
    const bars = summary.state === "loading";
    const lamp = this.lampMode(summary);
    // Nothing is off in a room without a lamp: such a tile has no word and no lamp (decision 0027).
    const word = summary.state === "off" && lamp === "none" ? "" : wordOf(summary, t);
    const room = summary.name || t.unnamed;
    const lit = summary.lightsOn > 0;
    // On old data a lamp that was on is not drawn as lit: nobody knows whether it still is.
    const old = summary.connection !== "connected" || summary.freshness !== "live";
    const none = switchableLights(summary).length === 0;
    const lampLabel = none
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
    // The ring is a colour, so each reason for it has a sign too: a word or a lamp for lights, a triangle
    // for media, and the dot for a sensor and for whatever else a person chose.
    const used =
      summary.motion ||
      (summary.inUse && !summary.playing && !(lit && (lamp !== "none" || summary.state === "on")));
    const [glyph, message] = this.news(summary);
    const damp = message === "" && summary.humidity !== null && `${Math.round(summary.humidity)}%`;
    const temperature = this.temperature(summary);
    // What the tile says, in this order: the room, the state word, its signs, the temperature, then the
    // humidity or a status. The lamp is a button of its own, so focus goes tile, then lamp.
    const says = [
      bars ? "" : room,
      word,
      used && t.inUse,
      summary.playing && t.playing,
      temperature === "\u2013" ? t.noTemperature : temperature,
      message,
      damp && `${t.humidity} ${damp}`,
    ]
      .filter(Boolean)
      .join(" ");
    // By place and not by name: this is in the first load, and every name would be in it three times.
    return [
      summary,
      t,
      bars,
      lamp,
      word,
      room,
      lit,
      old,
      none,
      lampLabel,
      used,
      glyph,
      message,
      damp,
      temperature,
      summary.state === "on" && old ? "off" : summary.state,
      html`<button
        class="main"
        type="button"
        aria-label=${says}
        aria-disabled=${this.cannotOpen(summary)}
        aria-busy=${bars}
        @click=${() => this.onOpen(summary)}
      ></button>`,
      (kind: string, label: string, inside: unknown) =>
        html`<button
          class="lamp ${kind}"
          ?data-lit=${lit && !old}
          type="button"
          aria-label=${label}
          aria-busy=${this.busy}
          aria-disabled=${this.busy || this.lampBlocked(summary)}
          @click=${() => this.onLamp()}
        >${inside}</button>`,
      html`<span class="sr-only" role="status">${this.busy ? t.switching : this.outcome(summary, false)}</span>`,
    ] as const;
  }

  protected override render(): TemplateResult {
    const [
      summary,
      t,
      bars,
      lamp,
      word,
      room,
      lit,
      old,
      none,
      lampLabel,
      used,
      glyph,
      message,
      damp,
      temperature,
      look,
      main,
      lampButton,
      status,
    ] = this.facts();
    const worded = this.home?.settings?.look.wishes.includes("extra_labels");
    // A sign, with its word next to it when somebody asked for that.
    const sign = (its: unknown, text: string) =>
      worded ? quiet("unit", html`${its}<span>${text}</span>`) : its;
    const lampIcon = firstIcon(lit ? "light-on" : "light");
    const lampWord = lit
      ? t.on(summary.lightsOn)
      : none
        ? t.lightsUnavailable(summary.lightsUnavailable)
        : t.off;
    const signs = html`${summary.playing ? sign(firstIcon("play"), t.playing) : nothing}${used ? sign(DOT, t.inUse) : nothing}${
      lamp === "icon"
        ? worded
          ? lampButton("unit", lampLabel, html`${lampIcon}<span>${lampWord}</span>`)
          : lampButton("lamp-icon", lampLabel, lampIcon)
        : nothing
    }`;
    const pill =
      word === ""
        ? nothing
        : html`<span class="state-pill" title=${word}>${firstIcon(STATE_ICONS[summary.state])}${word}</span>`;
    return html`<div class="tile${worded ? " worded" : ""}" data-state=${look} ?data-in-use=${summary.inUse} ?data-old=${old}>
      ${main}
      <span class="head">
        ${worded ? html`<span class="strut"></span>` : nothing}
        <span class="top">
          ${bars ? bar("bar-temp") : quiet("temp", temperature)}
          ${lamp === "pill" ? lampButton("pill", `${word}, ${lampLabel}`, pill) : quiet("pill", pill)}
        </span>
      </span>
      <span class="low">
        ${quiet("who", bars ? bar("bar-name") : renderName(room, t.unnamed, "name"))}
        ${
          worded
            ? html`<span class="meta words">${signs}${message ? sign(glyph, message) : nothing}${damp ? sign(firstIcon("humidity"), `${t.humidity} ${damp}`) : nothing}</span>`
            : html`<span class="signs">${signs}</span>${
                message
                  ? quiet("meta say", html`${glyph} ${message}`)
                  : summary.damp
                    ? quiet("meta damp", damp ? html`${firstIcon("humidity")} ${damp}` : nothing)
                    : nothing
              }`
        }
      </span>
      ${status}
    </div>`;
  }
}

if (!customElements.get("snugboard-room-tile")) {
  customElements.define("snugboard-room-tile", RoomTile);
}
