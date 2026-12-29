// The spans of a history (contract 1.4 to 1.7, section 6): a state and how long it lasted. A period
// without a report is a gap. It is said in words, and never joined to the spans next to it and never
// drawn as off or closed. The state of a span is raw text from the house: it gets our word through
// `meaning` (the same table as the cards), and a text that has no word is "Other state", never the
// text itself. Everything from the source is hostile, so a span that is not a span is left out.
// Pure: no DOM, so that node can test it.
import { type Meaning, meaning } from "../../data/meaning.ts";
import type { Item } from "../../data/types.ts";
import type { HistorySpan } from "../../home/types.ts";
import type { Messages } from "../../i18n/index.ts";

/** How a bar is filled: active (on, open, detected), idle, a state with no word of ours, or a gap. */
export type Tone = "active" | "idle" | "other" | "gap";

export interface Entry {
  readonly from: number;
  readonly to: number;
  /** "gap": nothing was reported. Otherwise the state of the span, as a meaning. */
  readonly meaning: Meaning | "gap";
  readonly tone: Tone;
}

/** A gap between two spans is shown when it is longer than this, so that rounding is not a gap. */
export const MIN_GAP_MS = 1_000;
/** A hole at the end of the period is shown when it is longer than this: the clock may differ a little. */
export const TRAILING_GAP_MS = 60_000;
/** At most this many entries are listed. The rest is counted. */
export const LIST_LIMIT = 100;

const ACTIVE: ReadonlySet<Meaning> = new Set<Meaning>([
  "on",
  "open",
  "opening",
  "closing",
  "detected",
  "unlocked",
  "unlocking",
  "locking",
  "jammed",
  "low",
]);

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/**
 * The meaning of one state text for the kind of this item, through the same table as a card. The
 * item is copied with the state of the span, so a text that is not one of the states that Home
 * Assistant defines is "unreported".
 */
export function spanMeaning(item: Item, value: unknown): Meaning {
  if (typeof value !== "string") return "unreported";
  const state = item.entity.state;
  if (state === null) return "unreported";
  return meaning({
    ...item,
    report: "live",
    entity: { ...item.entity, state: { ...state, value, availability: "available" } },
  });
}

/** The spans that can be used, inside [start, end], in time order, each starting where the one before ended. */
export function usableSpans(
  spans: readonly HistorySpan[] | undefined,
  start: number,
  end: number,
): HistorySpan[] {
  if (!Array.isArray(spans) || !(start < end)) return [];
  const kept: { span: HistorySpan; index: number }[] = [];
  spans.forEach((raw, index) => {
    if (typeof raw !== "object" || raw === null) return;
    const { from, to, value, availability } = raw as Partial<Record<keyof HistorySpan, unknown>>;
    if (!finite(from) || !finite(to) || typeof value !== "string") return;
    const a = Math.max(start, from);
    const b = Math.min(end, to);
    if (!(a < b)) return;
    kept.push({
      span: {
        from: a,
        to: b,
        value,
        availability:
          availability === "unavailable" || availability === "unknown" ? availability : "available",
      },
      index,
    });
  });
  kept.sort((x, y) => x.span.from - y.span.from || x.index - y.index);
  const out: HistorySpan[] = [];
  for (const { span } of kept) {
    const before = out[out.length - 1];
    // Overlap: the later span starts where the earlier one ended, so no time is counted twice.
    const from = before === undefined ? span.from : Math.max(span.from, before.to);
    if (from < span.to) out.push({ ...span, from });
  }
  return out;
}

/** True when a span says that the device did not report. */
function isGap(span: HistorySpan): boolean {
  return (
    span.availability !== "available" || span.value === "unavailable" || span.value === "unknown"
  );
}

function toneOf(m: Meaning): Tone {
  if (m === "unreported") return "other";
  return ACTIVE.has(m) ? "active" : "idle";
}

/**
 * The entries of a period, in time order: a state per span, and a gap for every time without a
 * report (an unavailable or unknown span, and a hole between two spans or at the end). Gaps that
 * touch are one gap. The start of the data is not a gap: Home Assistant may keep less than the period.
 */
export function entriesOf(
  item: Item,
  spans: readonly HistorySpan[] | undefined,
  start: number,
  end: number,
): Entry[] {
  const list = usableSpans(spans, start, end);
  const out: Entry[] = [];
  const push = (entry: Entry): void => {
    const last = out[out.length - 1];
    if (entry.meaning === "gap" && last !== undefined && last.meaning === "gap") {
      out[out.length - 1] = { ...last, to: Math.max(last.to, entry.to) };
    } else {
      out.push(entry);
    }
  };
  const gap = (from: number, to: number): Entry => ({ from, to, meaning: "gap", tone: "gap" });
  let reached: number | null = null;
  for (const span of list) {
    if (reached !== null && span.from - reached > MIN_GAP_MS) push(gap(reached, span.from));
    if (isGap(span)) {
      push(gap(span.from, span.to));
    } else {
      const m = spanMeaning(item, span.value);
      push({ from: span.from, to: span.to, meaning: m, tone: toneOf(m) });
    }
    reached = span.to;
  }
  if (reached !== null && end - reached > TRAILING_GAP_MS) push(gap(reached, end));
  return out;
}

/** Newest first, at most `limit`, and how many older entries are left out. */
export function listOf(
  entries: readonly Entry[],
  limit: number = LIST_LIMIT,
): { shown: Entry[]; leftOut: number } {
  const shown = entries.slice(-limit).reverse();
  return { shown, leftOut: entries.length - shown.length };
}

/** When the data starts: the first entry that is not a gap, or null. Home Assistant may keep less than the period. */
export function spansDataFrom(entries: readonly Entry[]): number | null {
  const first = entries[0];
  return first === undefined ? null : first.from;
}

/** Midnight in the calendar of the browser, of the day of `ms`. */
export function startOfDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Midnight that follows the day of `ms`. A day has 23 or 25 hours where the clock changes. */
export function nextDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/** No more rows than this, so that a period that is far too long cannot make a loop endless. */
const MAX_ROWS = 400;

export interface Piece {
  /** Share of the row, 0 to 1. */
  readonly x0: number;
  readonly x1: number;
  readonly tone: Tone;
}

export interface Row {
  readonly from: number;
  readonly to: number;
  readonly pieces: readonly Piece[];
}

function rowOf(entries: readonly Entry[], from: number, to: number): Row {
  const length = to - from;
  const pieces: Piece[] = [];
  for (const entry of entries) {
    const a = Math.max(entry.from, from);
    const b = Math.min(entry.to, to);
    if (!(a < b) || !(length > 0)) continue;
    pieces.push({ x0: (a - from) / length, x1: (b - from) / length, tone: entry.tone });
  }
  return { from, to, pieces };
}

/**
 * The bars: one per calendar day of the browser (so a day can be 23 or 25 hours long, and the bar
 * of that day is as long as the day), or a single one over the whole period.
 */
export function rowsOf(
  entries: readonly Entry[],
  start: number,
  end: number,
  by: "day" | "period",
): Row[] {
  if (!(start < end)) return [];
  if (by === "period") return [rowOf(entries, start, end)];
  const rows: Row[] = [];
  let from = startOfDay(start);
  while (from < end && rows.length < MAX_ROWS) {
    const to = nextDay(from);
    if (!(to > from)) break;
    rows.push(rowOf(entries, from, to));
    from = to;
  }
  return rows;
}

/** Our word for an entry, never the text of the house. */
export function entryWord(item: Item, entry: Entry, messages: Messages): string {
  const t = messages.cards;
  if (entry.meaning === "gap") return t.history.gap;
  switch (entry.meaning) {
    case "on":
      return t.common.on;
    case "off":
      return t.common.off;
    case "open":
      return item.kind === "lock" ? t.lock.states.open : t.common.open;
    case "closed":
      return t.common.closed;
    case "opening":
      return item.kind === "lock" ? t.lock.states.opening : t.common.opening;
    case "closing":
      return t.common.closing;
    case "detected":
      return item.kind === "motion" ? t.motion.detected : t.common.detected;
    case "clear":
      return item.kind === "motion" ? t.motion.clear : t.common.clear;
    case "locked":
    case "unlocked":
    case "locking":
    case "unlocking":
    case "jammed":
      return t.lock.states[entry.meaning];
    case "low":
      return t.battery.low;
    case "ok":
      return t.battery.notLow;
    default:
      return t.history.other;
  }
}
