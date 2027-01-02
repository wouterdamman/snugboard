// The shared card (contract 1.4 to 1.7, section 2; decision 0025). A card of one item: a head (the
// name, which opens the history, and at the right the value, which is the switch of what switches),
// the controls of the kind under it, and one line for messages. The base
// decides what no card may decide for itself: loading, no connection, old data and silence win over
// whatever the card would draw, a control works only on live data, and every action runs through
// `startAction`, so through the deliberate step. A card that extends it writes `face()` and
// `controls()` and nothing else (cards/README.md, "Making a card").
import {
  html,
  LitElement,
  nothing,
  type PropertyValues,
  type SVGTemplateResult,
  type TemplateResult,
} from "lit";
import { modelOf } from "../../data/cache.ts";
import { meaning } from "../../data/meaning.ts";
import { isWatched } from "../../data/security.ts";
import { isReliedOn, warns } from "../../data/security-page.ts";
import type { Item } from "../../data/types.ts";
import type { ActionData, HomeSnapshot, HomeSource } from "../../home/types.ts";
import { formatRelative } from "../../i18n/format-relative.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type IconName, icon } from "../../icons/icons.ts";
import { HISTORY_KINDS, sendHistory } from "../history-event.ts";
import type { ActionOutcome } from "./action.ts";
import { type AgeRule, ageText, oldAfter } from "./age.ts";
import { cardStyles } from "./card-styles.ts";
import type { DeliberateDialog, DeliberateOrigin, DeliberateResult } from "./deliberate-dialog.ts";
import { minuteTimer } from "./minute.ts";
import { NOTICE_ICONS, type Notice, noticeOf, renderNotice } from "./notice.ts";
import { signHere, signOf } from "./signs.ts";
import { startAction } from "./start-action.ts";
import { createTapHold } from "./tap-hold.ts";
import { renderName } from "./text.ts";
import { type WantedSend, WantedValue } from "./wanted.ts";

/** How loud the state is. Never the only difference: the word and the icon differ too. */
export type Tone = "idle" | "active" | "attention" | "alarm";

export interface Face {
  readonly icon: IconName;
  /** The state. Our own word from i18n; only the fallback card puts cleaned text of the house here. */
  readonly word: string;
  readonly tone: Tone;
  /** A second, quieter text: "21.5\u00b0", "60%". A number or a cleaned text. */
  readonly detail?: string;
  /** A state that reassures although it is not quiet ("Armed, away"). A quiet one always does. */
  readonly calm?: boolean;
  /** The whole state in words, when `word` alone does not say it ("Not low, 80%"). */
  readonly known?: string;
  /** Set by the base only: the last known state, when the state itself is not known now. */
  readonly last?: string;
}

/** The value of a card that switches: tapping it turns the thing on or off. */
export interface Toggle {
  readonly on: boolean;
  /** "71%", "On", "Off", "2 of 3 on": the state, and the face of the switch. */
  readonly text: string;
  readonly press: (event: Event) => void;
}

/** "row": one line, without a surface of its own. "brief": a card with only what is used most, on Home. */
export type CardForm = "card" | "row" | "brief";

/** A message goes away after this time, or when the card gets another item. */
export const MESSAGE_MS = 20_000;

const SCREEN_ONLY = "sr-only";

/** A number is large; words, and a sentence with a date in it, have the size of text. */
export const isWords = (detail: string) => detail.length > 12 || !/\d/.test(detail);

/** Where a tap was, for the confirmation: the control gets the focus back, and is not under the finger. */
export function originOf(from: Event | DeliberateOrigin): DeliberateOrigin {
  if (!("type" in from)) return from;
  const target = from.currentTarget;
  const trigger =
    typeof HTMLElement !== "undefined" && target instanceof HTMLElement ? target : undefined;
  const pointer = from as Partial<MouseEvent>;
  const hasPoint =
    typeof pointer.detail === "number" &&
    pointer.detail > 0 &&
    typeof pointer.clientX === "number" &&
    typeof pointer.clientY === "number";
  return {
    ...(trigger === undefined ? {} : { trigger }),
    ...(hasPoint ? { x: pointer.clientX as number, y: pointer.clientY as number } : {}),
  };
}

export abstract class ItemCard extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    dialog: { attribute: false },
    itemId: { attribute: "item-id" },
    language: {},
    now: { attribute: false },
    form: { reflect: true },
    busy: { state: true },
    sending: { state: true },
    message: { state: true },
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  /** The one dialog of the panel. */
  declare dialog: Pick<DeliberateDialog, "open"> | null;
  declare itemId: string;
  declare language: string;
  /** The time of Home Assistant, for ages: `source.serverNow()`. Null while it is not known. */
  declare now: () => number | null;
  declare form: CardForm;
  /** An action is running (also while the confirmation is open): a second tap does nothing. */
  declare busy: boolean;
  /** The call is on its way: only now the card says "Sending". */
  declare sending: boolean;
  /** What the last action says, for MESSAGE_MS. */
  declare message: string;

  static override styles = cardStyles;

  /** Rises when the card gets another item: an answer for the old one is dropped. */
  private run = 0;
  /** Aborts the question that this card asked, when the card leaves or shows another item. */
  private asking: AbortController | undefined;
  private seen: Item | undefined;
  private seenId = "";
  private messageTimer: ReturnType<typeof setTimeout> | undefined;
  /** What waits, with what looks whether it can still be sent. */
  private readonly wanteds = new Map<WantedValue<never>, (item: Item, value: never) => boolean>();
  /**
   * What was said stays for its time, also when the thing reports: it is about a press, and the report
   * can come from that press.
   */
  protected kept = false;
  /** The sentence of the age as it was drawn, and a way to work it out again. */
  private ageDrawn: string | null = null;
  private ageNow: (() => string | null) | null = null;
  private stopMinute: (() => void) | null = null;
  private readonly hold = createTapHold({
    control: () => this.renderRoot.querySelector<HTMLElement>(".history"),
  });

  constructor() {
    super();
    this.dialog = null;
    this.itemId = "";
    this.language = "en";
    this.now = () => this.source?.serverNow() ?? null;
    this.busy = false;
    this.sending = false;
    this.message = "";
    this.form = "card";
  }

  /** A card whose value is its switch says how. Null: the value only tells something. */
  protected toggle(_item: Item): Toggle | null {
    return null;
  }

  /** What the item looks like when it reports. Called only for an item that is live and speaks. */
  protected abstract face(item: Item): Face;

  /** The controls of the kind. `usable` is false whenever nothing may be pressed. */
  protected controls(_item: Item, _usable: boolean): TemplateResult | typeof nothing {
    return nothing;
  }

  /** Whether the head shows the history button. The kinds are in HISTORY_KINDS. */
  protected hasHistory(item: Item): boolean {
    return HISTORY_KINDS.includes(item.kind);
  }

  /**
   * True when the item says nothing we can use: Home Assistant does not report it, or its state is
   * not one that Home Assistant defines for its kind. Then no state is drawn, only "Not reporting".
   * The fallback card overrides this: it shows any state as the text it is.
   */
  protected isSilent(item: Item): boolean {
    return item.report !== "live" || meaning(item) === "unreported";
  }

  /**
   * Makes a wanted value (a plus and a minus, or a choice). `fits` looks whether it can still be sent when
   * the item reports something else: if not, the base drops it and says so.
   */
  protected wantedValue<T>(
    send: WantedSend<T>,
    fits: (item: Item, value: T) => boolean,
  ): WantedValue<T> {
    const wanted = new WantedValue(this, send);
    this.wanteds.set(wanted as never, fits);
    return wanted;
  }

  /** The item of this card, or undefined while there is none (loading, or an id we do not know). */
  currentItem(): Item | undefined {
    return this.home === undefined ? undefined : modelOf(this.home).items.get(this.itemId);
  }

  /** The notice that wins over the item, or null when the card may show it as live. */
  currentNotice(): Notice | null {
    const item = this.currentItem();
    return noticeOf({ home: this.home, item: item ?? null, empty: item === undefined });
  }

  /** What the head shows, after the notices have had their say. Public so that a test can read it. */
  describe(item: Item | undefined): Face {
    const t = messagesFor(this.language);
    if (item === undefined) {
      return { icon: NOTICE_ICONS.empty, word: t.notice.empty, tone: "idle" };
    }
    const notice = this.currentNotice();
    if (notice === "loading") {
      return { icon: NOTICE_ICONS.loading, word: t.notice.loading, tone: "idle" };
    }
    const quiet = notice === "stale" || notice === "offline";
    if (this.isSilent(item)) {
      return {
        icon: "silent",
        word: t.notice.silent,
        tone: quiet || !isWatched(item) ? "idle" : "attention",
      };
    }
    const face = this.face(item);
    if (!quiet) return face;
    if (!isReliedOn(item)) return { ...face, tone: "idle" };
    // A state that warns goes on warning; the notice next to it says that it is old.
    // Motion is no danger: it keeps its word, but old data is not lit (decision 0025).
    if (item.kind === "motion" && face.tone === "active") return { ...face, tone: "idle" };
    if ((face.tone !== "idle" && face.calm !== true) || warns(item)) return face;
    // A calm one is not known now. What it was is said smaller, never as the state.
    return {
      icon: NOTICE_ICONS.stale,
      word: t.cards.common.notKnown,
      tone: "idle",
      ...(face.known === undefined && face.detail !== undefined ? { detail: face.detail } : {}),
      last: face.known ?? face.word,
    };
  }

  /** True when a control may work now: live data, an item that reports, and not silent. */
  protected canAct(): boolean {
    const item = this.currentItem();
    return item !== undefined && this.currentNotice() === null && !this.isSilent(item);
  }

  /** Says something for MESSAGE_MS, or nothing. The word is ours. */
  protected say(text: string | null): void {
    clearTimeout(this.messageTimer);
    this.messageTimer = undefined;
    this.message = text ?? "";
    if (text === null || text === "") return;
    this.messageTimer = setTimeout(() => {
      this.message = "";
    }, MESSAGE_MS);
  }

  /**
   * One action of the card, through `startAction`. Nothing happens when a call is running or the
   * data is not live. The entity is the item of the card unless a card names another (a member of a
   * group). Gives the outcome so that a card can add its own word ("Sent").
   */
  protected async act(
    from: Event | DeliberateOrigin,
    service: string,
    data?: ActionData,
    entityId: string = this.itemId,
  ): Promise<DeliberateResult | undefined> {
    if (this.busy || !this.canAct()) return undefined;
    const run = this.run;
    this.busy = true;
    const asking = new AbortController();
    this.asking = asking;
    this.kept = false;
    this.say(null);
    const result = await startAction(
      { source: this.source, home: this.home, dialog: this.dialog },
      { entityId, service, ...(data === undefined ? {} : { data }) },
      { ...originOf(from), signal: asking.signal },
      () => {
        if (run === this.run) this.sending = true;
      },
    );
    if (run !== this.run) return result;
    this.busy = false;
    this.sending = false;
    this.say(this.sentenceOf(result));
    return result;
  }

  /** Nothing after `done` and `cancelled`; a sentence for every other outcome. */
  protected sentenceOf(result: DeliberateResult | ActionOutcome): string | null {
    const t = messagesFor(this.language).cards.common;
    switch (result) {
      case "failed":
        return t.failed;
      case "unknown":
        return t.noAnswer;
      case "changed":
        return t.changed;
      case "refused":
        return t.refused;
      default:
        return null;
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    const item = this.currentItem();
    const other = changed.has("itemId") && this.itemId !== this.seenId;
    if (other) this.stop();
    if (other || (item !== this.seen && !this.kept)) this.say(null);
    const usable = this.canAct();
    this.wanteds.forEach((fits, wanted) => {
      const { value, timer } = wanted;
      if (value === null || (!other && usable && item && fits(item, value))) return;
      wanted.discard();
      if (other || timer === undefined) return;
      this.say(this.sentenceOf(usable ? "changed" : "refused"));
      this.kept = true;
    });
    this.seen = item;
    this.seenId = this.itemId;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Every card listens to the one timer of the page: the age moves on while the home is quiet.
    // floor-ok: subscribe is the shared timer of our own cards, not a browser API
    this.stopMinute ??= minuteTimer.subscribe(() => this.minutePassed());
  }

  /** The answer of a call that is still running is dropped (run), so nothing else would end it. */
  private stop(): void {
    this.run += 1;
    this.asking?.abort();
    this.busy = false;
    this.sending = false;
  }

  /** A minute passed: the card is drawn again only when its sentence of the age is another one. */
  private minutePassed(): void {
    const now = this.ageNow;
    if (now !== null && now() !== this.ageDrawn) this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.stopMinute?.();
    this.stopMinute = null;
    this.stop();
    // Who leaves the page right after a press did press: it is sent now. What asks first is not: its question
    // goes away with the card.
    this.wanteds.forEach((_, wanted) => {
      wanted.flush();
      this.stop();
    });
    this.say(null);
    this.hold.dispose(); // floor-ok: our own tap-hold object, not a browser API
    super.disconnectedCallback();
  }

  private historyAvailable(): boolean {
    return this.home?.freshness === "live" && this.home.connection === "connected";
  }

  private onHistory(event: MouseEvent): void {
    if (this.hold.swallowClick(event) || !this.historyAvailable()) return;
    if (this.itemId !== "") sendHistory(this, { entityId: this.itemId });
  }

  /** The name. With a history it is the button that opens it, with a chevron. */
  protected renderTitle(item: Item): TemplateResult {
    const t = messagesFor(this.language).cards.common;
    if (!this.hasHistory(item)) return renderName(item.name, t.unnamed, "name");
    return html`<button
      class="history"
      type="button"
      aria-label=${t.history(item.name)}
      aria-disabled=${this.historyAvailable() ? "false" : "true"}
      @click=${(event: MouseEvent) => this.onHistory(event)}
    >${renderName(item.name, t.unnamed, "name")}${icon("forward")}</button>`;
  }

  /**
   * The sign at the left of a line that a person operates, or null: then the line has none. What its icon in
   * Home Assistant or its class says, else what `kind` draws. The sign is decoration: the words say it too.
   */
  protected sign(_item: Item): SVGTemplateResult | null {
    return null;
  }

  /** What stands under the name in such a line, when the control at its right does not say the state. */
  protected under(_item: Item, _face: Face): string {
    return "";
  }

  protected signOr(item: Item, kind: () => SVGTemplateResult): SVGTemplateResult {
    return signHere(signOf(item)) ?? kind();
  }

  /** What a person operates at the right end of a line of a list. Null: the line only tells something. */
  protected operated(item: Item, face: Face): TemplateResult | null {
    return this.toggle(item) === null ? null : this.renderValue(item, face);
  }

  /** The value at the right end of the line: a switch, or the state with its icon. */
  protected renderValue(item: Item, face: Face): TemplateResult {
    const words = messagesFor(this.language).cards.common;
    const toggle = this.isSilent(item) ? null : this.toggle(item);
    if (toggle === null) return html`<span class="pill">${icon(face.icon)}${face.word}</span>`;
    const usable = this.canAct();
    const plain = this.sign(item) === null;
    const worded = this.home?.settings?.look.wishes.includes("extra_labels");
    return html`<button
      class="switch"
      type="button"
      role="switch"
      aria-checked=${toggle.on ? "true" : "false"}
      aria-label=${`${toggle.text}, ${words.toggle(item.name)}`}
      aria-disabled=${usable ? "false" : "true"}
      @click=${(event: MouseEvent) => {
        if (!this.hold.swallowClick(event) && usable) toggle.press(event);
      }}
    >${
      plain
        ? html`<span class="switch-face">${icon(face.icon)}<span>${toggle.text}</span></span>`
        : html`${worded ? html`<span class="said">${toggle.text}</span>` : nothing}<span class="flip"></span>`
    }</button>`;
  }

  private renderHead(item: Item, face: Face, notice: Notice | null): TemplateResult {
    // The value of a switch says the detail already.
    const plain = this.isSilent(item) || this.toggle(item) === null;
    return html`<div
      class="head"
      @pointerdown=${(event: PointerEvent) => this.hold.onPointerDown(event)}
      @pointermove=${(event: PointerEvent) => this.hold.onPointerMove(event)}
      @pointerup=${(event: PointerEvent) => this.hold.onPointerUp(event)}
      @pointercancel=${(event: PointerEvent) => this.hold.onPointerCancel(event)}
      @contextmenu=${(event: Event) => this.hold.onContextMenu(event)}
    >
      <div class="line">${this.renderTitle(item)}${this.renderValue(item, face)}</div>
      ${!plain || face.detail === undefined || face.detail === "" ? nothing : html`<span class="detail" data-words=${isWords(face.detail) ? "true" : "false"}>${face.detail}</span>`}
    </div>
    ${this.renderMeta(item, face, notice)}`;
  }

  private renderMeta(item: Item, face: Face, notice: Notice | null): TemplateResult {
    const t = messagesFor(this.language);
    return html`<div class="meta">
      ${notice === "stale" || notice === "offline" ? renderNotice(notice, this.language) : nothing}
      ${face.last === undefined ? nothing : html`<span class="last">${t.cards.common.lastKnown(face.last)}</span>`}
      ${this.renderAgeOf(item, face)}
    </div>`;
  }

  /**
   * One line of a list card: the name at the left, the value at the right, and a chevron when a tap
   * opens the history. A live age is short ("25 minutes ago") and stands before the value; what a
   * silent or old thing says is a whole sentence and gets a line of its own.
   */
  private renderRow(item: Item, face: Face, notice: Notice | null): TemplateResult {
    const t = messagesFor(this.language).cards.common;
    const silent = this.isSilent(item);
    const calm = notice === null && !silent;
    const sign = this.sign(item);
    const side = silent ? null : this.operated(item, face);
    const under = calm && sign !== null ? this.under(item, face) : "";
    if (sign !== null)
      return html`<div class="line tool"><span class="sign" data-tone=${silent ? "idle" : face.tone}>${sign}</span
        ><div class="name-cell">${this.renderTitle(item)}${
          under !== ""
            ? html`<div class="meta">${under}</div>`
            : calm
              ? nothing
              : this.renderMeta(item, face, notice)
        }</div>${side ?? (silent ? this.renderValue(item, face) : nothing)}</div>`;
    if (side !== null) {
      return html`<div class="line">${this.renderTitle(item)}${side}</div>
        ${notice === null ? nothing : this.renderMeta(item, face, notice)}`;
    }
    const at = item.entity.state?.lastChanged;
    const now = this.now();
    const live = calm ? this.age(item) : null;
    // Without the time of Home Assistant there is no short age: then the whole sentence is there.
    const short =
      live !== null && now !== null && typeof at === "number"
        ? formatRelative(this.language, Math.min(at, now), now)
        : null;
    this.ageNow = () => this.age(item);
    this.ageDrawn = this.ageNow();
    // A number is the value and our word for it is the quiet part; for words it is the other way.
    const number = face.detail !== undefined && !isWords(face.detail);
    const strong = number ? face.detail : face.word;
    const quiet = number ? face.word : face.detail;
    // The quiet part is there for a sensor whose name says nothing; it is not said twice.
    const said =
      quiet === undefined || item.name.toLowerCase().includes(quiet.toLowerCase()) ? null : quiet;
    const body = html`<span class="name-cell">${renderName(item.name, t.unnamed, "name")}</span
      ><span class="value-cell">${
        face.tone === "idle" && said !== null && !(number && item.kind === "battery")
          ? html`<span class="quiet">${said}</span>`
          : nothing
      }${short === null ? nothing : html`<span class="quiet sb-age">${short}</span>`}<span
        class="value"
        >${face.tone === "idle" && !silent ? nothing : icon(face.icon)}${
          number && face.tone !== "idle" ? `${face.word}, ${strong}` : strong
        }</span
      ></span>`;
    const history = this.hasHistory(item);
    return html`${
      history
        ? html`<button
            class="line history"
            type="button"
            aria-disabled=${this.historyAvailable() ? "false" : "true"}
            @click=${(event: MouseEvent) => this.onHistory(event)}
          >${body}<span class="sr-only">${t.showHistory}</span>${icon("forward")}</button>`
        : html`<div class="line">${body}</div>`
    }${calm && (short !== null || live === null) ? nothing : this.renderMeta(item, face, notice)}`;
  }

  private age(item: Item, rule?: AgeRule): string | null {
    return ageText(item, this.now(), this.language, rule, oldAfter(this.home));
  }

  /** The sentence of the age (or nothing), remembering how to work it out again after a minute. */
  private renderAgeOf(item: Item, face: Face): TemplateResult | typeof nothing {
    const rule = face.last === undefined ? undefined : "always";
    const hidden = this.isSilent(item) && item.report === "live";
    const sentence = (): string | null => (hidden ? null : this.age(item, rule));
    this.ageNow = sentence;
    this.ageDrawn = sentence();
    return this.ageDrawn === null ? nothing : html`<span class="sb-age">${this.ageDrawn}</span>`;
  }

  protected override render(): TemplateResult {
    const t = messagesFor(this.language);
    const item = this.currentItem();
    const notice = this.currentNotice();
    if (notice === "loading") {
      return html`<div class="card" data-notice="loading" data-tone="idle" aria-busy="true">
        <div class="head">
          <span class="bar bar-pill" aria-hidden="true"></span>
          <span class="bar bar-name" aria-hidden="true"></span>
        </div>
        <span class="${SCREEN_ONLY}">${t.notice.loading}</span>
      </div>`;
    }
    const face = this.describe(item);
    if (item === undefined) {
      return html`<div class="card" data-notice="empty" data-tone="idle">
        <div class="head">
          <span class="pill">${icon(face.icon)}${face.word}</span>
          ${renderName(null, t.cards.common.unnamed, "name")}
        </div>
      </div>`;
    }
    if (this.form === "row") {
      const text = this.sending ? t.cards.common.sending : this.message;
      return html`<div
        class="row"
        data-kind=${item.kind}
        data-tone=${face.tone}
        data-notice=${notice ?? (this.isSilent(item) ? "silent" : "none")}
        aria-busy=${this.busy ? "true" : "false"}
      >${this.renderRow(item, face, notice)}<p class="message" role="status">${text}</p></div>`;
    }
    const usable = this.canAct();
    const silent = this.isSilent(item);
    const controls = silent ? nothing : this.controls(item, usable);
    const dataNotice = notice ?? (silent ? "silent" : "none");
    return html`<div
      class="card"
      data-tone=${face.tone}
      data-notice=${dataNotice}
      aria-busy=${this.busy ? "true" : "false"}
    >
      ${this.renderHead(item, face, notice)}
      ${controls === nothing ? nothing : html`<div class="controls">${controls}</div>`}
      <p class="message" role="status">${this.sending ? t.cards.common.sending : this.message}</p>
    </div>`;
  }
}
