// `<snugboard-slider>` (contract 1.4 to 1.7, section 2): a native range input with a visible label,
// a value text and `aria-valuetext`. It sends `slider-commit` only when the person lets go or
// presses a key, never while dragging. The whole track takes a finger, so the slider decides itself
// what a finger wants (`onDown`): a move up or down scrolls the page and sends nothing, a move
// sideways slides, and a tap sets the value there. A value that Home Assistant reports
// while a person drags does not move the thumb. After a commit the thumb stays where it was put
// until the card has an answer (`busy` falls) or a new reported value arrives, and then shows the
// reported value again, whatever it is: the slider never draws what was asked for.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { baseStyles, focusStyles } from "../../design/styles.ts";
import { formatNumber } from "../../i18n/format.ts";

export const SLIDER_COMMIT = "slider-commit";

export interface SliderCommit {
  readonly value: number;
}

declare global {
  interface HTMLElementEventMap {
    "slider-commit": CustomEvent<SliderCommit>;
  }
}

/** A finger that moved this far has a direction: up or down is a scroll, sideways slides. */
const SLOP_PX = 8;
/** The browser reports its own idea of a press until just after it: that is not a second press. */
const ECHO_MS = 500;

/** The fill of the track is written from a number we computed, never from data. */
const FILL = "--sb-slider-fill";

export class SnugboardSlider extends LitElement {
  static override properties = {
    label: {},
    min: { type: Number },
    max: { type: Number },
    step: { type: Number },
    value: { attribute: false },
    format: { attribute: false },
    language: {},
    disabled: { type: Boolean, reflect: true },
    busy: { type: Boolean },
    draft: { state: true },
    tone: { reflect: true },
    plain: { type: Boolean },
  };

  declare label: string;
  declare min: number;
  declare max: number;
  declare step: number;
  /** What Home Assistant reports, or null when it does not say. */
  declare value: number | null;
  /** Makes the text of a value ("60%"). The default is the plain number. */
  declare format: ((value: number) => string) | undefined;
  declare language: string;
  declare disabled: boolean;
  /** The card is waiting for Home Assistant. */
  declare busy: boolean;
  /** Where the person put the thumb, or null while the thumb shows the reported value. */
  declare draft: number | null;
  /** "accent" for the amount of something that is on (a lamp); anything else is neutral. */
  declare tone: string | undefined;
  /** No row with the label and the value: the card says both right above the slider. */
  declare plain: boolean;
  private committed = false;
  /** The pointer that is down. A finger does not slide before it has a direction. */
  private press: { id: number; x: number; y: number; sliding: boolean } | null = null;
  private echoUntil = 0;

  constructor() {
    super();
    this.label = "";
    this.min = 0;
    this.max = 100;
    this.step = 1;
    this.value = null;
    this.language = "en";
    this.disabled = false;
    this.busy = false;
    this.draft = null;
    this.plain = false;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      :host {
        display: block;
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        align-items: baseline;
      }
      label {
        min-width: 0;
        margin-right: var(--sb-space-2);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-strong);
        overflow-wrap: break-word;
        /* Breaks between words first; a word that is wider than the card is broken at the end of the line
           instead of sticking out. word-break also lets the flex item shrink below its longest word. */
        word-break: break-word;
      }
      .value {
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-light);
      }
      input {
        display: block;
        width: 100%;
        height: var(--sb-height-tap-min);
        margin: 0;
        padding: 0;
        background: transparent;
        cursor: pointer;
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
        overflow: hidden;
        border-radius: var(--sb-radius-control);
        touch-action: pan-y;
        --fill: var(--sb-text-secondary);
        --bar: var(--sb-surface-card);
        --side: calc((var(--sb-icon-size-large) - var(--sb-space-1)) / 2);
      }
      input:disabled {
        cursor: default;
      }
      /*
       * The track is the whole height of the target, filled up to the thumb (decision 0025). The
       * thumb is a bar inside the fill: its transparent sides are part of it, so it never touches
       * the edge.
       */
      :host([tone="accent"]) input {
        --fill: var(--sb-accent);
        --bar: var(--sb-on-accent);
      }
      input[data-empty] {
        --bar: var(--sb-text-secondary);
      }
      /* What cannot be used, or is old, is never drawn as lit. */
      :host([disabled]) input {
        --fill: var(--sb-track);
        --bar: var(--sb-text-secondary);
      }
      input::-webkit-slider-runnable-track {
        height: var(--sb-height-tap-min);
        background: linear-gradient(
          to right,
          var(--fill) var(--sb-slider-fill, 0),
          var(--sb-surface-control) var(--sb-slider-fill, 0)
        );
      }
      input::-moz-range-track {
        height: var(--sb-height-tap-min);
        background: var(--sb-surface-control);
      }
      input::-moz-range-progress {
        height: var(--sb-height-tap-min);
        background: var(--fill);
      }
      input::-webkit-slider-thumb {
        -webkit-appearance: none;
        box-sizing: border-box;
        width: var(--sb-icon-size-large);
        height: var(--sb-icon-size-medium);
        margin-top: var(--sb-space-3);
        border: solid transparent;
        border-width: 0 var(--side);
        background: var(--bar) padding-box;
      }
      input::-moz-range-thumb {
        box-sizing: border-box;
        width: var(--sb-icon-size-large);
        height: var(--sb-icon-size-medium);
        border: solid transparent;
        border-width: 0 var(--side);
        border-radius: 0;
        background: var(--bar) padding-box;
      }
      .row {
        margin-bottom: var(--sb-space-1);
      }
      @media (forced-colors) {
        input {
          /* floor-ok: a browser without it never has forced colours, or draws its own slider */
          forced-color-adjust: none;
          border: var(--sb-line-hairline) solid ButtonText;
          --sb-surface-control: ButtonFace;
          --sb-surface-card: ButtonFace;
          --sb-on-accent: ButtonFace;
          --sb-text-secondary: ButtonText;
          --sb-accent: ButtonText;
          --sb-track: GrayText;
        }
      }
    `,
  ];

  protected override willUpdate(changed: PropertyValues): void {
    // After a commit the reported value, or the end of the wait, gives the thumb back.
    if (!this.committed) return;
    if (changed.has("value") || (changed.has("busy") && !this.busy)) {
      this.draft = null;
      this.committed = false;
    }
  }

  /** The number the thumb stands at. */
  private shown(): number {
    const value = this.draft ?? this.value ?? this.min;
    return Math.min(this.max, Math.max(this.min, value));
  }

  /** Nothing is filled: the lamp is off, the value is not known or it is the lowest. */
  private isEmpty(): boolean {
    return this.draft === null && (this.value === null || this.value <= this.min);
  }

  private text(value: number | null): string {
    if (value === null) return "\u2013";
    return this.format ? this.format(value) : formatNumber(this.language, value);
  }

  protected override updated(changed: PropertyValues): void {
    // The card shows the number that a person drags to, where it shows the reported one otherwise.
    // After the commit the card shows what is reported again: it never says what was asked for.
    if (changed.has("draft"))
      this.dispatchEvent(
        new CustomEvent<number | null>("slider-draft", {
          detail: this.committed ? null : this.draft,
        }),
      );
    // Not a binding: the browser moves the thumb too, and a binding would not see that.
    const input = this.renderRoot.querySelector("input");
    if (input !== null) input.value = String(this.shown());
    const span = this.max - this.min;
    const share = span > 0 ? ((this.shown() - this.min) / span) * 100 : 0;
    const thumb = "var(--sb-icon-size-large)";
    this.style.setProperty(
      FILL,
      this.isEmpty() ? "0" : `calc((100% - ${thumb}) * ${share / 100} + ${thumb})`,
    );
  }

  /** The value under a pointer: the middle of the thumb goes there. */
  private valueAt(x: number): number {
    const input = this.renderRoot.querySelector("input") as HTMLInputElement;
    const box = input.getBoundingClientRect();
    const size = getComputedStyle(input).getPropertyValue("--sb-icon-size-large");
    const thumb = Number.parseFloat(size) || 0;
    const share = Math.min(1, Math.max(0, (x - box.left - thumb / 2) / (box.width - thumb)));
    const steps = Math.round((share * (this.max - this.min)) / this.step);
    return Math.min(this.max, this.min + steps * this.step);
  }

  private onDown(event: PointerEvent): void {
    if (this.disabled || !event.isPrimary || event.button !== 0) return;
    const sliding = event.pointerType === "mouse";
    this.press = { id: event.pointerId, x: event.clientX, y: event.clientY, sliding };
    (event.target as Element).setPointerCapture(event.pointerId);
    if (sliding) this.draft = this.valueAt(event.clientX);
  }

  private onMove(event: PointerEvent): void {
    const press = this.press;
    if (press === null || press.id !== event.pointerId) return;
    if (!press.sliding) {
      const across = Math.abs(event.clientX - press.x);
      const along = Math.abs(event.clientY - press.y);
      if (Math.max(across, along) < SLOP_PX) return;
      if (along >= across) {
        this.leave();
        return;
      }
      press.sliding = true;
    }
    this.draft = this.valueAt(event.clientX);
  }

  /** The pointer is gone, or the browser took it for scrolling. Nothing is sent. */
  private leave(): void {
    this.press = null;
    this.echoUntil = performance.now() + ECHO_MS;
    this.draft = null;
    this.requestUpdate();
  }

  private onUp(event: PointerEvent): void {
    if (this.press?.id !== event.pointerId) return;
    const value = this.valueAt(event.clientX);
    this.leave();
    if (value !== this.value) this.ask(value);
  }

  private onCancel(event: PointerEvent): void {
    if (this.press?.id === event.pointerId) this.leave();
  }

  /** True when the browser reports the press that this slider handles itself. */
  private isEcho(): boolean {
    if (this.press === null && performance.now() >= this.echoUntil) return false;
    this.requestUpdate();
    return true;
  }

  private onKey(): void {
    this.echoUntil = 0;
  }

  private onInput(event: Event): void {
    if (this.isEcho()) return;
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) this.draft = value;
  }

  /** The person let go without a change: the thumb shows the reported value again. */
  private onRelease(): void {
    setTimeout(() => {
      if (!this.committed) this.draft = null;
    }, 0);
  }

  private onChange(event: Event): void {
    if (this.isEcho()) return;
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) this.ask(value);
  }

  private ask(value: number): void {
    if (this.disabled) return;
    // The card is waiting for an answer and refuses a second action: nothing is sent, so the thumb
    // must not keep a value that was never asked for.
    if (this.busy) {
      this.draft = null;
      return;
    }
    this.draft = value;
    this.committed = true;
    // With the keyboard the draft is this value already: the card must hear that it is over.
    this.requestUpdate("draft", null);
    this.dispatchEvent(
      new CustomEvent<SliderCommit>(SLIDER_COMMIT, { detail: { value }, bubbles: true }),
    );
    // A card that accepts the commit is busy by the end of this task. If it is not, nothing is on
    // its way (the card refused, or does not wait), and no answer will come to give the thumb back.
    setTimeout(() => {
      if (this.committed && !this.busy) {
        this.draft = null;
        this.committed = false;
      }
    }, 0);
  }

  protected override render(): TemplateResult {
    const reported = this.draft === null && this.value === null ? null : this.shown();
    const text = this.text(reported);
    return html`${
      this.plain
        ? nothing
        : html`<div class="row">
        <label for="range">${this.label}</label>
        <span class="value">${text}</span>
      </div>`
    }
      <input
        id="range"
        aria-label=${this.plain ? this.label : nothing}
        type="range"
        min=${this.min}
        max=${this.max}
        step=${this.step}
        aria-valuetext=${text}
        ?disabled=${this.disabled}
        ?data-empty=${this.isEmpty()}
        @input=${(event: Event) => this.onInput(event)}
        @change=${(event: Event) => this.onChange(event)}
        @pointerdown=${(event: PointerEvent) => this.onDown(event)}
        @pointermove=${(event: PointerEvent) => this.onMove(event)}
        @pointerup=${(event: PointerEvent) => this.onUp(event)}
        @pointercancel=${(event: PointerEvent) => this.onCancel(event)}
        @keydown=${() => this.onKey()}
        @keyup=${() => this.onRelease()}
        @blur=${() => this.onRelease()}
      />`;
  }
}

if (!customElements.get("snugboard-slider")) {
  customElements.define("snugboard-slider", SnugboardSlider);
}
