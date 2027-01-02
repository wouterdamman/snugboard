// <snugboard-energy-chart>: the last 24 hours (docs/contracts/3.3d-energy.md, section 3). The sun is an area and the
// house a line, on one axis in kW. A finger, the mouse or the arrow keys go along it. Only numbers that we worked out
// are in the picture, never a text of the house.
import { css, html, LitElement, nothing, svg, type TemplateResult } from "lit";
import { formatTime } from "../cards/history/format.ts";
import { chartStyles } from "../design/energy-styles.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { languageOf } from "../i18n/first.ts";
import { formatNumber } from "../i18n/format.ts";
import { DAY, type Day, highest, type Spot, topOf } from "./energy-day.ts";
import { powerIn } from "./energy-text.ts";
import { ENERGY_WORDS } from "./energy-words.ts";
import { sizeAll } from "./size-all.ts";

const WIDE = 1000;
const HIGH = 100;
/** The times under the line: four round hours of the clock of Home Assistant. */
const ROUND = /^(?:00|06|12|18)\D00(?:\s\D+)?$/;
/** So near the end stands "now". */
const NEAR_END = 0.88;

type Line = "sun" | "house";

export class EnergyChart extends LitElement {
  static override properties = {
    day: { attribute: false },
    language: {},
    zone: {},
    at: { state: true },
  };

  declare day: Day | undefined;
  declare language: string;
  declare zone: string | undefined;
  /** The step that somebody points at. */
  declare private at: number | null;

  constructor() {
    super();
    this.language = "en";
    this.at = null;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    chartStyles,
    css`
      :host {
        display: block;
        position: relative;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-label);
      }
      .frame {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        grid-column-gap: var(--sb-space-2);
        padding-top: var(--sb-space-5);
      }
      .axis {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        margin: calc(var(--sb-font-size-label) * -0.7) 0;
        text-align: end;
      }
      .plot {
        position: relative;
        border-radius: var(--sb-radius-inner);
        touch-action: pan-y;
        cursor: crosshair;
      }
      svg {
        display: block;
        width: 100%;
        height: 100%;
        overflow: visible;
      }
      path {
        fill: none;
        stroke-linejoin: round;
        stroke-linecap: round;
        vector-effect: non-scaling-stroke;
      }
      .guide {
        stroke: var(--sb-line);
      }
      .sun {
        stroke: var(--sb-accent);
      }
      .house {
        stroke: var(--sb-text-primary);
      }
      .area {
        fill: var(--sb-accent);
        fill-opacity: 0.25;
        stroke: none;
      }
      [data-size] {
        left: calc(var(--size) * 1%);
      }
      .cursor {
        position: absolute;
        top: 0;
        bottom: 0;
        border-left: var(--sb-line-hairline) solid var(--sb-text-secondary);
        pointer-events: none;
      }
      .times {
        position: relative;
        grid-column: 2;
        margin-top: var(--sb-space-1);
      }
      .times > span {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
      }
      .times > :last-child {
        right: 0;
        transform: none;
      }
      .tip {
        position: absolute;
        transform: translateX(calc(var(--size) * -1%));
        top: 0;
        max-width: 100%;
        padding: 0 var(--sb-space-2);
        border-radius: var(--sb-radius-inner);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        font-size: var(--sb-font-size-meta);
        pointer-events: none;
      }
      @media (forced-colors: active) {
        .sun {
          stroke: Highlight;
        }
        .house,
        .guide {
          stroke: CanvasText;
        }
        .area {
          fill: Highlight;
        }
      }
    `,
  ];

  private get t() {
    return ENERGY_WORDS[languageOf(this.language)];
  }

  private nameOf(line: Line): string {
    return line === "sun" ? this.t.sun : this.day?.withCar ? this.t.houseWithCar : this.t.house;
  }

  /** Where a step stands, as a part of the width: in its middle. */
  private wide(spot: number): number {
    return Math.min(1, ((spot + 0.5) * (this.day as Day).step) / DAY);
  }

  private timeOf(at: number): string {
    return formatTime(this.language, at, this.zone);
  }

  /** "14:15, Sun 3.2 kW, House 0.8 kW". What is not known is said so. */
  private sentence(spot: Spot | undefined): string {
    if (spot === undefined) return "";
    const said = (["sun", "house"] as const)
      .filter((line) => spot[line] !== undefined)
      .map((line) => {
        const kw = spot[line];
        return `${this.nameOf(line)} ${typeof kw === "number" ? powerIn(this.language, kw) : this.t.notKnown.toLowerCase()}`;
      });
    return [this.timeOf(spot.at), ...said].join(", ");
  }

  /** The parts of a line between its gaps. */
  private parts(line: Line, top: number): readonly (readonly (readonly [number, number])[])[] {
    const parts: (readonly [number, number])[][] = [[]];
    (this.day as Day).spots.forEach((spot, at) => {
      const kw = spot[line];
      if (typeof kw === "number")
        parts[parts.length - 1]?.push([this.wide(at) * WIDE, HIGH - (kw / top) * HIGH]);
      else if (parts[parts.length - 1]?.length) parts.push([]);
    });
    return parts.filter((part) => part.length > 0);
  }

  private line(part: readonly (readonly [number, number])[]): string {
    const points = part.map(([x, y]) => `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`);
    // One step alone is a dot: a line without length has round ends.
    return `M${points.join("L")}${points.length === 1 ? `L${points[0]}` : ""}`;
  }

  private point(event: PointerEvent): void {
    const { day } = this;
    if (day === undefined) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const share = (event.clientX - box.left) / Math.max(1, box.width);
    this.at = Math.max(0, Math.min(day.spots.length - 1, Math.floor((share * DAY) / day.step)));
  }

  private key(event: KeyboardEvent): void {
    const last = (this.day?.spots.length ?? 1) - 1;
    const now = this.at ?? last;
    const hour = Math.round(3_600_000 / (this.day?.step ?? 3_600_000));
    const to: Readonly<Record<string, number>> = {
      ArrowLeft: now - 1,
      ArrowDown: now - 1,
      ArrowRight: now + 1,
      ArrowUp: now + 1,
      PageDown: now - hour,
      PageUp: now + hour,
      Home: 0,
      End: last,
    };
    const next = Object.prototype.hasOwnProperty.call(to, event.key) ? to[event.key] : undefined;
    if (next === undefined) return;
    event.preventDefault();
    this.at = Math.max(0, Math.min(last, next));
  }

  protected override updated(): void {
    sizeAll(this.renderRoot);
  }

  protected override render(): TemplateResult | typeof nothing {
    const { day, language, t } = this;
    if (day === undefined || day.spots.length === 0) return nothing;
    const top = topOf(day.spots);
    const digits = top % 2 === 0 ? 0 : 1;
    const lines = (["sun", "house"] as const).filter((line) =>
      day.spots.some((spot) => spot[line] !== undefined),
    );
    // Alone it is filled, as the sun is otherwise.
    const filled: Line = lines.includes("sun") ? "sun" : "house";
    const last = day.spots.length - 1;
    const at = this.at === null ? null : Math.min(this.at, last);
    const share = at === null ? 0 : this.wide(at) * 100;
    const leave = () => {
      this.at = null;
    };
    return html`<div class="frame">
        <div class="axis" aria-hidden="true">${[top, top / 2, 0].map(
          (value) => html`<span>${formatNumber(language, value, value === 0 ? 0 : digits)}</span>`,
        )}</div>
        <div
          class="plot"
          role="slider"
          tabindex="0"
          aria-label=${t.along}
          aria-valuemin="0"
          aria-valuemax=${last}
          aria-valuenow=${at ?? last}
          aria-valuetext=${this.sentence(day.spots[at ?? last])}
          @keydown=${this.key}
          @pointerdown=${this.point}
          @pointermove=${this.point}
          @pointerleave=${(event: PointerEvent) => {
            // A finger always leaves when it lets go, and then somebody wants to read.
            if (event.pointerType === "mouse") leave();
          }}
          @pointercancel=${leave}
          @blur=${leave}
        >
          <svg viewBox="0 0 ${WIDE} ${HIGH}" preserveAspectRatio="none" focusable="false" aria-hidden="true">
            ${[0, HIGH / 2, HIGH].map((y) => svg`<path class="guide" d=${`M0 ${y}H${WIDE}`}></path>`)}
            ${lines.map((line) =>
              this.parts(line, top).map((part) => {
                const d = this.line(part);
                const ends = [part[0]?.[0], part[part.length - 1]?.[0]];
                return svg`${
                  line === filled
                    ? svg`<path class="area" d=${`${d}L${ends[1]} ${HIGH}L${ends[0]} ${HIGH}Z`}></path>`
                    : nothing
                }<path class=${line} d=${d}></path>`;
              }),
            )}
          </svg>
          ${at === null ? nothing : html`<span class="cursor" data-size=${share}></span>`}
        </div>
        <div class="times" aria-hidden="true">${day.spots
          .map(({ at: from }) => ({ share: (from - day.start) / DAY, time: this.timeOf(from) }))
          .filter(({ share, time }) => ROUND.test(time) && share > 1 - NEAR_END && share < NEAR_END)
          .map(
            ({ share, time }) => html`<span data-size=${share * 100}>${time}</span>`,
          )}<span>${t.nowTime}</span></div>
      </div>
      ${
        at === null
          ? nothing
          : html`<span class="tip" aria-hidden="true" data-size=${share}>${this.sentence(day.spots[at])}</span>`
      }
      <p class="sr-only">${lines
        .map((line) => {
          const most = highest(day.spots, line);
          return most === null
            ? ""
            : t.most(this.nameOf(line), powerIn(language, most.kw), this.timeOf(most.at));
        })
        .join(" ")}</p>`;
  }
}

if (!customElements.get("snugboard-energy-chart"))
  customElements.define("snugboard-energy-chart", EnergyChart);
