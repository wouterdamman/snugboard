// The history pop-up (sub-phase 1.7, contract 1.4 to 1.7, section 6): the history of one item in a
// native dialog. A number kind (temperature, humidity, battery) shows a line of the averages and a
// table with the real highest and lowest; a state kind (a lamp, a door, a lock) shows a bar per day
// and a list of the changes. It opens only after a tap, asks one request at a time, and has no way to
// call a service: it only reads `source.history`, and a unit test reads the source of this folder.
//
// Asking and aborting (threat T17): nothing is asked while a card renders, only when the person
// opens it or taps another period or "Try again". Another period, closing, removal from the page, a
// lost connection and a new source abort the running request, and an answer of a request that is no
// longer the current one is dropped, also when the source ignores the abort.
//
// Floor: Chrome 67 and Safari 15.4. <dialog> and showModal(), AbortController and Intl are all there;
// no flex `gap`, no `inset`.
import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { modelOf } from "../../data/cache.ts";
import type { Item } from "../../data/types.ts";
import { HomeSourceError } from "../../home/errors.ts";
import type {
  HistoryBucket,
  HistoryResult,
  HistorySpan,
  HomeSnapshot,
  HomeSource,
} from "../../home/types.ts";
import { formatDateTime } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { icon } from "../../icons/icons.ts";
import { ageText } from "../base/age.ts";
import { renderName } from "../base/text.ts";
import { formatDay, formatDuration, formatWithUnit, unitText } from "./format.ts";
import { renderBar, renderLine } from "./graph.ts";
import { historyStyles } from "./history-styles.ts";
import { summarize, usableBuckets } from "./numbers.ts";
import { PERIOD_BUCKETS, PERIOD_IDS, type PeriodId, periodRange, shapeOf } from "./periods.ts";
import { type Entry, entriesOf, entryWord, listOf, rowsOf, type Tone } from "./spans.ts";

type Status = "loading" | "ready" | "noConnection" | "failed";

/** What a request gave, already sorted out. `entityId` is the item it was asked for. */
type Loaded =
  | { readonly shape: "numeric"; readonly buckets: readonly HistoryBucket[]; readonly unit: string }
  | { readonly shape: "spans"; readonly spans: readonly HistorySpan[] };

const FOCUSABLE = "button, [href], input, select, textarea, [tabindex]";

/** The element that has the focus inside a shadow root. */
function activeIn(root: ShadowRoot | Document): Element | null {
  return root.activeElement;
}

export class HistoryDialog extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    language: {},
    now: { attribute: false },
    entityId: { state: true },
    period: { state: true },
    status: { state: true },
    loaded: { state: true },
    opened: { state: true },
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare language: string;
  /**
   * The time of Home Assistant (`source.serverNow()`), or null while it is not known. Every period
   * ends at the moment the pop-up opened.
   */
  declare now: () => number | null;
  declare private entityId: string;
  declare private period: PeriodId;
  declare private status: Status;
  declare private loaded: Loaded | null;
  declare private opened: boolean;

  static override styles = historyStyles;

  /** The moment the pop-up opened: the end of every period. */
  private openedAt = 0;
  /** False when the time of Home Assistant was not known at that moment (the pop-up says so). */
  private timeKnown = true;
  private trigger: HTMLElement | null = null;
  /** The card that holds the trigger, for a focus that has somewhere to go when the trigger left. */
  private anchor: Element | null = null;
  /** Rises with every request and every opening: an answer of an older one is dropped. */
  private run = 0;
  private controller: AbortController | null = null;
  private backdropPress = false;

  constructor() {
    super();
    this.language = "en";
    this.now = () => this.source?.serverNow() ?? null;
    this.entityId = "";
    this.period = "hours24";
    this.status = "loading";
    this.loaded = null;
    this.opened = false;
  }

  /**
   * Opens for one item, after a tap. The id is data: an id that is not in the house, or of a kind
   * without a history, shows nothing and asks nothing. `trigger` gets the focus back on closing.
   */
  open(entityId: string, trigger?: HTMLElement | null): void {
    const item = this.itemFor(entityId);
    if (item === undefined || shapeOf(item) === null) return;
    this.abortRunning();
    this.run += 1;
    const opening = this.run;
    this.entityId = entityId;
    this.trigger = trigger ?? null;
    const root = trigger?.getRootNode();
    this.anchor = root instanceof ShadowRoot ? root.host : null;
    const at = this.now();
    this.timeKnown = typeof at === "number" && Number.isFinite(at);
    this.openedAt = this.timeKnown ? (at as number) : this.latestTime();
    this.period = "hours24";
    this.loaded = null;
    this.status = "loading";
    this.opened = true;
    void this.updateComplete.then(() => {
      if (opening !== this.run || !this.opened) return;
      const dialog = this.dialogElement();
      if (dialog === null) return;
      if (!dialog.open) {
        if (typeof dialog.showModal !== "function") {
          this.finish(false);
          return;
        }
        try {
          dialog.showModal();
        } catch {
          this.finish(false);
          return;
        }
      }
      this.renderRoot.querySelector<HTMLElement>(".close")?.focus();
      this.load();
    });
  }

  /**
   * The end of a period when the time of Home Assistant is not known: the later of the clock of the
   * tablet and the newest time of a change that Home Assistant itself gave. A tablet whose clock is
   * behind then still shows the newest changes, and one that is ahead is not made worse.
   */
  private latestTime(): number {
    let latest = Date.now();
    for (const entity of this.home?.entities.values() ?? []) {
      const at = entity.state?.lastChanged;
      if (typeof at === "number" && Number.isFinite(at) && at > latest) latest = at;
    }
    return latest;
  }

  private itemFor(entityId: string): Item | undefined {
    return this.home === undefined ? undefined : modelOf(this.home).items.get(entityId);
  }

  private dialogElement(): HTMLDialogElement | null {
    return this.renderRoot.querySelector("dialog");
  }

  /** Stops the request that runs, if any. Its answer will not be drawn. */
  private abortRunning(): void {
    const controller = this.controller;
    this.controller = null;
    controller?.abort();
  }

  /** Asks for the history of the current period. One at a time: the running one is aborted first. */
  private load(): void {
    this.abortRunning();
    this.run += 1;
    const run = this.run;
    const item = this.itemFor(this.entityId);
    const shape = item === undefined ? null : shapeOf(item);
    if (item === undefined || shape === null) {
      this.status = "failed";
      return;
    }
    this.loaded = null;
    const source = this.source;
    if (source === undefined || this.home?.connection !== "connected") {
      this.status = "noConnection";
      return;
    }
    this.status = "loading";
    const controller = new AbortController();
    this.controller = controller;
    const { start, end } = periodRange(this.openedAt, this.period);
    const entityId = this.entityId;
    let asked: Promise<HistoryResult>;
    try {
      asked = source.history({
        entityId,
        start,
        end,
        shape,
        ...(shape === "numeric" ? { buckets: PERIOD_BUCKETS[this.period] } : {}),
        signal: controller.signal,
      });
    } catch {
      this.controller = null;
      this.status = "failed";
      return;
    }
    const current = () => run === this.run && !controller.signal.aborted;
    asked.then(
      (result) => {
        if (!current()) return;
        this.controller = null;
        const kept = this.accept(result, entityId, shape);
        this.loaded = kept;
        this.status = kept === null ? "failed" : "ready";
      },
      (error: unknown) => {
        if (!current()) return;
        this.controller = null;
        this.status =
          error instanceof HomeSourceError && error.code === "not_connected"
            ? "noConnection"
            : "failed";
      },
    );
  }

  /** Only an answer for this item, in the shape that was asked for, is used. */
  private accept(
    result: HistoryResult,
    entityId: string,
    shape: "spans" | "numeric",
  ): Loaded | null {
    if (typeof result !== "object" || result === null) return null;
    if (result.entityId !== entityId || result.shape !== shape) return null;
    if (result.shape === "numeric") {
      return {
        shape: "numeric",
        buckets: Array.isArray(result.buckets) ? result.buckets : [],
        unit: unitText(result.unit),
      };
    }
    return { shape: "spans", spans: Array.isArray(result.spans) ? result.spans : [] };
  }

  private choose(period: PeriodId): void {
    if (period === this.period && this.status !== "failed" && this.status !== "noConnection") {
      return;
    }
    this.period = period;
    this.load();
  }

  /** Closes the dialog. The `close` event does the rest, for Escape as well. */
  private close(): void {
    const dialog = this.dialogElement();
    if (dialog?.open) dialog.close();
    else this.finish(true);
  }

  /** The dialog is closed, by us, by Escape or by the backdrop. */
  private finish(restoreFocus: boolean): void {
    this.abortRunning();
    this.run += 1;
    const trigger = this.trigger;
    const anchor = this.anchor;
    this.opened = false;
    this.loaded = null;
    this.entityId = "";
    this.trigger = null;
    this.anchor = null;
    if (restoreFocus) this.returnFocus(trigger, anchor);
  }

  /** Back to the trigger; when it left the page, to the card that held it, or else the first control of the page. */
  private returnFocus(trigger: HTMLElement | null, anchor: Element | null): void {
    if (trigger?.isConnected) {
      trigger.focus({ preventScroll: true });
      return;
    }
    if (anchor?.isConnected) {
      const inside = anchor.shadowRoot?.querySelector<HTMLElement>(FOCUSABLE);
      if (inside) {
        inside.focus({ preventScroll: true });
        return;
      }
    }
    const root = this.getRootNode();
    if (root instanceof ShadowRoot || root instanceof Document) {
      root.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (!this.opened) return;
    if (changed.has("source") && changed.get("source") !== undefined) {
      // Another source: the request that runs was made to the old one.
      this.load();
      return;
    }
    if (changed.has("home")) {
      if (this.itemFor(this.entityId) === undefined) {
        // The item is gone from the house: nothing is left to show.
        this.abortRunning();
        this.dialogElement()?.close();
        return;
      }
      if (this.status === "loading" && this.home?.connection !== "connected") {
        // A lost connection ends the request that runs; "Try again" asks anew.
        this.abortRunning();
        this.run += 1;
        this.status = "noConnection";
      }
    }
  }

  override disconnectedCallback(): void {
    this.abortRunning();
    this.run += 1;
    if (this.opened) {
      this.opened = false;
      this.loaded = null;
      this.entityId = "";
    }
    super.disconnectedCallback();
  }

  private onNativeClose(): void {
    if (this.opened) this.finish(true);
  }

  /** The backdrop is the dialog element itself: the sheet fills the box of the dialog. */
  private onPointerDown(event: PointerEvent): void {
    this.backdropPress = event.target === this.dialogElement();
  }

  private onClick(event: MouseEvent): void {
    const started = this.backdropPress;
    this.backdropPress = false;
    if (started && event.target === this.dialogElement()) this.close();
  }

  /** The browser lets Tab leave a modal dialog for its own controls: the focus stays inside. */
  private onKeyDown(event: KeyboardEvent): void {
    if (event.key !== "Tab") return;
    const controls = Array.from(this.renderRoot.querySelectorAll<HTMLElement>("button"));
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (first === undefined || last === undefined) return;
    const active = activeIn(this.renderRoot as ShadowRoot);
    if (event.shiftKey && (active === first || active === null)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || active === null)) {
      event.preventDefault();
      first.focus();
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    // Nothing is drawn until the first tap, so a closed page has no extra heading.
    if (!this.opened) return nothing;
    const item = this.itemFor(this.entityId);
    const t = messagesFor(this.language).cards.history;
    return html`<dialog
      aria-label=${item === undefined ? t.loading : t.title(item.name)}
      @close=${() => this.onNativeClose()}
      @pointerdown=${(event: PointerEvent) => this.onPointerDown(event)}
      @click=${(event: MouseEvent) => this.onClick(event)}
      @keydown=${(event: KeyboardEvent) => this.onKeyDown(event)}
    >
      <div class="sheet">
        <div class="top">
          <h2>${renderName(item?.name, t.loading)}</h2>
          <button class="close" type="button" aria-label=${t.close} @click=${() => this.close()}>
            ${icon("close")}
          </button>
        </div>
        ${this.renderAge(item)}
        <div class="periods" role="group" aria-label=${t.period}>
          ${PERIOD_IDS.map(
            (id) => html`<button
              type="button"
              aria-pressed=${this.period === id ? "true" : "false"}
              @click=${() => this.choose(id)}
            >${t[id]}</button>`,
          )}
        </div>
        <div class="body">${item === undefined ? nothing : this.renderBody(item)}</div>
      </div>
    </dialog>`;
  }

  /** When the item last changed, or how long it has not reported: at the top, whatever the kind. */
  private renderAge(item: Item | undefined): TemplateResult | typeof nothing {
    if (item === undefined) return nothing;
    const text = ageText(item, this.now(), this.language, "always");
    return text === null ? nothing : html`<p class="age">${text}</p>`;
  }

  private renderBody(item: Item): TemplateResult {
    const t = messagesFor(this.language).cards.history;
    const lost = this.home?.connection !== "connected";
    switch (this.status) {
      case "loading":
        return html`<p class="state" role="status" aria-busy="true">${t.loading}</p>`;
      case "noConnection":
        return html`<div class="state" role="status">
          <p>${t.noConnection}</p>
          <button type="button" @click=${() => this.load()}>${t.retry}</button>
        </div>`;
      case "failed":
        return html`<div class="state" role="status">
          <p>${t.failed}</p>
          <button type="button" @click=${() => this.load()}>${t.retry}</button>
        </div>`;
      default:
        return html`${lost ? html`<p class="note" role="status">${t.noConnection}</p>` : nothing}
          ${this.renderData(item)}`;
    }
  }

  private renderData(item: Item): TemplateResult {
    const loaded = this.loaded;
    const t = messagesFor(this.language).cards.history;
    if (loaded === null) return html`<p class="state">${t.noData}</p>`;
    const { start, end } = periodRange(this.openedAt, this.period);
    const data =
      loaded.shape === "numeric"
        ? this.renderNumbers(loaded, start, end)
        : this.renderSpans(item, loaded, start, end);
    return this.timeKnown ? data : html`<p class="note" role="status">${t.timeUnknown}</p>${data}`;
  }

  private renderNumbers(
    loaded: Extract<Loaded, { shape: "numeric" }>,
    start: number,
    end: number,
  ): TemplateResult {
    const language = this.language;
    const t = messagesFor(language).cards.history;
    const summary = summarize(usableBuckets(loaded.buckets), start, end);
    if (summary === null) return html`<p class="state">${t.noData}</p>`;
    const { unit } = loaded;
    const high = formatWithUnit(language, summary.highest.value, unit);
    const low = formatWithUnit(language, summary.lowest.value, unit);
    const row = (label: string, value: string, at: number | null): TemplateResult =>
      html`<tr>
        <th scope="row">${label}</th>
        <td>${value}</td>
        <td>${at === null ? nothing : t.atTime(formatDateTime(language, at))}</td>
      </tr>`;
    return html`<p class="note">${t.dataFrom(formatDateTime(language, summary.dataFrom))}</p>
      <div class="graph" aria-hidden="true">
        ${renderLine(summary.lineParts)}
        <div class="ends">
          <span>${formatDateTime(language, start)}</span>
          <span>${formatDateTime(language, end)}</span>
        </div>
      </div>
      <p class="summary">${t.summary(low, high)}</p>
      <p class="note">${t.averagesNote}</p>
      <table>
        <tbody>
          ${row(t.highest, high, summary.highest.at)}
          ${row(t.lowest, low, summary.lowest.at)}
          ${row(t.average, formatWithUnit(language, summary.average, unit), null)}
        </tbody>
      </table>`;
  }

  private renderSpans(
    item: Item,
    loaded: Extract<Loaded, { shape: "spans" }>,
    start: number,
    end: number,
  ): TemplateResult {
    const language = this.language;
    const messages = messagesFor(language);
    const t = messages.cards.history;
    const entries = entriesOf(item, loaded.spans, start, end);
    const first = entries[0];
    if (first === undefined) return html`<p class="state">${t.noData}</p>`;
    const { shown, leftOut } = listOf(entries);
    const rows = rowsOf(entries, start, end, this.period === "hours24" ? "period" : "day");
    const legend = new Map<Tone, Set<string>>();
    for (const entry of entries) {
      const words = legend.get(entry.tone) ?? new Set<string>();
      words.add(entryWord(item, entry, messages));
      legend.set(entry.tone, words);
    }
    const line = (
      entry: Entry,
    ): TemplateResult => html`<tr data-gap=${entry.meaning === "gap" ? "true" : "false"}>
      <td>${formatDateTime(language, entry.from)}</td>
      <td>${entryWord(item, entry, messages)}</td>
      <td>${formatDuration(language, entry.to - entry.from)}</td>
    </tr>`;
    return html`<p class="note">${t.dataFrom(formatDateTime(language, first.from))}</p>
      <div class="graph" aria-hidden="true">
        ${rows.map(
          (row) => html`<div class="day">
            <span class="day-label">${this.period === "hours24" ? t.hours24 : formatDay(language, row.from)}</span>
            ${renderBar(row)}
          </div>`,
        )}
        <ul class="legend">
          ${(["active", "idle", "other", "gap"] as const)
            .filter((tone) => legend.has(tone))
            .map(
              (tone) =>
                html`<li><span class="swatch" data-tone=${tone}></span>${Array.from(legend.get(tone) ?? []).join(" / ")}</li>`,
            )}
        </ul>
      </div>
      <p class="summary">${t.changeCount(entries.length)}</p>
      <table>
        <caption>${t.changes}</caption>
        <thead>
          <tr><th scope="col">${t.time}</th><th scope="col">${t.state}</th><th scope="col">${t.duration}</th></tr>
        </thead>
        <tbody>${shown.map(line)}</tbody>
      </table>
      ${leftOut > 0 ? html`<p class="note">${t.leftOut(leftOut)}</p>` : nothing}`;
  }
}

if (!customElements.get("snugboard-history-dialog")) {
  customElements.define("snugboard-history-dialog", HistoryDialog);
}
