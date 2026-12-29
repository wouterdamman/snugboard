// The pictures of the history pop-up: a line and the bars of the days. Both are drawn as an SVG from
// numbers that we computed (`numbers.ts`, `spans.ts`), written as attributes through a real SVG
// template. No text of the house is ever in the picture: not a unit, not a name, not a state. The
// picture is for the eyes only; the table and the list are the accessible form, so the caller hides
// it from a screen reader and gives a summary in words.
import { type SVGTemplateResult, svg } from "lit";
import type { Point } from "./numbers.ts";
import type { Row, Tone } from "./spans.ts";

const LINE_WIDTH = 600;
const LINE_HEIGHT = 160;
const PAD = 8;
const BAR_WIDTH = 1000;
const BAR_HEIGHT = 20;

/** A number for an attribute: finite, two digits after the point, "0" for anything else. */
export function fixed(value: number): string {
  return Number.isFinite(value) ? (Math.round(value * 100) / 100).toString() : "0";
}

function xOf(share: number): number {
  return PAD + share * (LINE_WIDTH - 2 * PAD);
}

function yOf(share: number): number {
  return PAD + (1 - share) * (LINE_HEIGHT - 2 * PAD);
}

/** The path of one part of the line, as text made of numbers and the letters M and L only. */
export function pathOf(part: readonly Point[]): string {
  return part
    .map((point, i) => `${i === 0 ? "M" : "L"}${fixed(xOf(point.x))} ${fixed(yOf(point.y))}`)
    .join(" ");
}

/** The line of the averages. A part of one point is a dot, so that a single bucket is seen. */
export function renderLine(lineParts: readonly (readonly Point[])[]): SVGTemplateResult {
  return svg`<svg class="line" viewBox="0 0 ${LINE_WIDTH} ${LINE_HEIGHT}" focusable="false" aria-hidden="true">
    <line class="guide" x1=${fixed(PAD)} x2=${fixed(LINE_WIDTH - PAD)} y1=${fixed(PAD)} y2=${fixed(PAD)}></line>
    <line class="guide" x1=${fixed(PAD)} x2=${fixed(LINE_WIDTH - PAD)} y1=${fixed(LINE_HEIGHT - PAD)} y2=${fixed(LINE_HEIGHT - PAD)}></line>
    ${lineParts.map((part) => {
      const first = part[0];
      if (first === undefined) return svg``;
      if (part.length === 1) {
        return svg`<circle class="dot" cx=${fixed(xOf(first.x))} cy=${fixed(yOf(first.y))} r="3"></circle>`;
      }
      return svg`<path class="stroke" d=${pathOf(part)}></path>`;
    })}
  </svg>`;
}

/** One bar: the pieces of a day or of the period, as rectangles. */
export function renderBar(row: Row): SVGTemplateResult {
  return svg`<svg class="bar" viewBox="0 0 ${BAR_WIDTH} ${BAR_HEIGHT}" preserveAspectRatio="none" focusable="false" aria-hidden="true">
    <rect class="track" x="0" y="0" width=${BAR_WIDTH} height=${BAR_HEIGHT}></rect>
    ${row.pieces.map((piece) => {
      // At least one unit wide so that a short piece is seen, and never past the end of the bar.
      const x = Math.min(BAR_WIDTH - 1, Math.max(0, piece.x0 * BAR_WIDTH));
      const width = Math.min(BAR_WIDTH - x, Math.max(1, (piece.x1 - piece.x0) * BAR_WIDTH));
      return svg`<rect class="piece" data-tone=${piece.tone satisfies Tone} x=${fixed(x)} y="0" width=${fixed(width)} height=${BAR_HEIGHT}></rect>`;
    })}
  </svg>`;
}
