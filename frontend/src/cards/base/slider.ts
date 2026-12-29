// `<snugboard-slider>` (contract 1.4 to 1.7, section 2): a native range input with a visible label,
// a value text and `aria-valuetext`. It sends `slider-commit` only when the person lets go or
// presses a key (the browser's `change`), never while dragging. A value that Home Assistant reports
// while a person drags does not move the thumb. After a commit the thumb stays where it was put
// until the card has an answer (`busy` falls) or a new reported value arrives, and then shows the
// reported value again, whatever it is: the slider never draws what was asked for.
import { css, html, LitElement, type PropertyValues, type TemplateResult } from "lit";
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
  private committed = false;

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
      }
      input:disabled {
        cursor: default;
      }
      input::-webkit-slider-runnable-track {
        height: var(--sb-space-2);
        border-radius: var(--sb-radius-inner);
        background: linear-gradient(
          to right,
          var(--sb-text-soft) var(--sb-slider-fill, 0%),
          var(--sb-track) var(--sb-slider-fill, 0%)
        );
      }
      input::-moz-range-track {
        height: var(--sb-space-2);
        border-radius: var(--sb-radius-inner);
        background: var(--sb-track);
      }
      input::-moz-range-progress {
        height: var(--sb-space-2);
        border-radius: var(--sb-radius-inner);
        background: var(--sb-text-soft);
      }
      input::-webkit-slider-thumb {
        -webkit-appearance: none;
        width: var(--sb-icon-size-large);
        height: var(--sb-icon-size-large);
        margin-top: calc((var(--sb-space-2) - var(--sb-icon-size-large)) / 2);
        border: var(--sb-line-strong) solid var(--sb-surface-card);
        border-radius: var(--sb-radius-round);
        background: var(--sb-text-primary);
      }
      input::-moz-range-thumb {
        width: var(--sb-icon-size-large);
        height: var(--sb-icon-size-large);
        border: var(--sb-line-strong) solid var(--sb-surface-card);
        border-radius: var(--sb-radius-round);
        background: var(--sb-text-primary);
      }
      input:disabled::-webkit-slider-thumb {
        background: var(--sb-state-off);
      }
      input:disabled::-moz-range-thumb {
        background: var(--sb-state-off);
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

  private text(value: number | null): string {
    if (value === null) return "\u2013";
    return this.format ? this.format(value) : formatNumber(this.language, value);
  }

  protected override updated(): void {
    const span = this.max - this.min;
    const share = span > 0 ? ((this.shown() - this.min) / span) * 100 : 0;
    this.style.setProperty(FILL, `${Math.round(share)}%`);
  }

  private onInput(event: Event): void {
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
    const value = Number((event.target as HTMLInputElement).value);
    if (!Number.isFinite(value) || this.disabled) return;
    // The card is waiting for an answer and refuses a second action: nothing is sent, so the thumb
    // must not keep a value that was never asked for.
    if (this.busy) {
      this.draft = null;
      return;
    }
    this.draft = value;
    this.committed = true;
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
    return html`<div class="row">
        <label for="range">${this.label}</label>
        <span class="value">${text}</span>
      </div>
      <input
        id="range"
        type="range"
        min=${this.min}
        max=${this.max}
        step=${this.step}
        .value=${String(this.shown())}
        aria-valuetext=${text}
        ?disabled=${this.disabled}
        @input=${(event: Event) => this.onInput(event)}
        @change=${(event: Event) => this.onChange(event)}
        @pointerup=${() => this.onRelease()}
        @keyup=${() => this.onRelease()}
        @blur=${() => this.onRelease()}
      />`;
  }
}

if (!customElements.get("snugboard-slider")) {
  customElements.define("snugboard-slider", SnugboardSlider);
}
