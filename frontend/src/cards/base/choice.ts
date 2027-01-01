// <snugboard-choice>: one of several, as a closed field with an arrow (decision 0048). With a few options it
// unfolds rows of our own with a round mark, under the line; more open the list of the browser. It holds
// nothing: who uses it says what is chosen and hears `choose`. The texts are hostile input and go in as text.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { baseStyles, focusStyles } from "../../design/styles.ts";

/** So many options are rows of our own. */
const OWN_ROWS = 8;

export class Choice extends LitElement {
  static override properties = {
    label: {},
    options: { attribute: false },
    place: { attribute: false },
    wanted: { type: Boolean },
    usable: { type: Boolean },
    none: {},
    open: { state: true },
  };

  /** What is chosen here, for a screen reader. */
  declare label: string;
  declare options: readonly string[];
  /** Which of them is chosen now. Below zero: none of them. */
  declare place: number;
  /** It was asked for and is not reported yet. */
  declare wanted: boolean;
  declare usable: boolean;
  /** The words for none of them. */
  declare none: string;
  declare private open: boolean;

  constructor() {
    super();
    this.label = "";
    this.options = [];
    this.place = -1;
    this.wanted = false;
    this.usable = false;
    this.none = "";
    this.open = false;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      /* Its two parts stand in the line of whoever uses it: the field at the end, the rows under it. */
      :host {
        display: contents;
      }
      .open,
      select {
        box-sizing: border-box;
        min-width: 0;
        max-width: 100%;
        min-height: var(--sb-height-tap-min);
        padding: 0 var(--sb-space-3);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-text-secondary);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-weight: var(--sb-font-weight-strong);
      }
      /* The closed field of a choice looks the same with few options and with many. */
      select,
      .open {
        padding-right: var(--sb-space-7);
        text-align: start;
        text-overflow: ellipsis;
        cursor: pointer;
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
      }
      .field {
        position: relative;
        flex: 0 1 auto;
        min-width: 0;
        margin: var(--sb-space-1) 0 var(--sb-space-1) auto;
        max-width: 100%;
      }
      .field::after {
        content: "";
        position: absolute;
        top: 50%;
        right: var(--sb-space-4);
        width: var(--sb-space-2);
        height: var(--sb-space-2);
        margin-top: calc(var(--sb-space-2) * -0.75);
        border: solid var(--sb-text-secondary);
        border-width: 0 var(--sb-line-strong) var(--sb-line-strong) 0;
        transform: rotate(45deg);
        pointer-events: none;
      }
      .open {
        overflow-wrap: anywhere;
      }
      .options {
        flex: 0 0 100%;
        min-width: 0;
        margin: 0 0 var(--sb-space-2);
        padding: 0;
        border: 0;
      }
      .options label {
        position: relative;
        display: flex;
        align-items: center;
        min-height: var(--sb-height-row);
        overflow-wrap: anywhere;
        cursor: pointer;
      }
      .options label + label {
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
      /* The real input lies over its row, so a finger, a keyboard and a screen reader all find it. */
      .options input {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        opacity: 0;
        cursor: inherit;
      }
      .options span {
        flex: 1 1 0;
        min-width: 0;
      }
      .options i {
        flex: none;
        width: var(--sb-space-6);
        height: var(--sb-space-6);
        margin-left: var(--sb-space-4);
        border: var(--sb-line-strong) solid var(--sb-text-secondary);
        border-radius: var(--sb-radius-round);
      }
      .options input:checked ~ i {
        border: calc(var(--sb-space-2) - var(--sb-line-hairline)) solid var(--sb-accent);
      }
      .options input:focus ~ i {
        outline: var(--sb-line-ring-width) solid var(--sb-focus);
        outline-offset: var(--sb-line-ring-offset);
      }
      .options input:focus:not(:focus-visible) ~ i {
        outline: none;
      }
      [data-wanted] {
        border-style: dashed;
        border-color: var(--sb-text-primary);
      }
      [aria-disabled="true"] {
        background: transparent;
        border: var(--sb-line-hairline) dashed var(--sb-text-secondary);
        color: var(--sb-text-secondary);
        cursor: default;
      }
    `,
  ];

  private choose(event: Event): void {
    const { value } = event.target as HTMLInputElement | HTMLSelectElement;
    if (this.usable && value !== "")
      this.dispatchEvent(new CustomEvent("choose", { detail: { place: Number(value), event } }));
    // What is not taken over does not stay on the screen: see updated().
    this.requestUpdate();
  }

  /** Shows the options or puts them away. The focus goes to the one that is chosen, and back to the field. */
  private fold(open: boolean): void {
    if (open && !this.usable) return;
    this.open = open;
    void this.updateComplete.then(() => {
      const of = (query: string) => this.renderRoot.querySelector<HTMLElement>(query);
      (open ? (of(".options input:checked") ?? of(".options input")) : of(".open"))?.focus();
    });
  }

  protected override render(): TemplateResult {
    const { options, place, usable, label } = this;
    const wanted = this.wanted ? "true" : nothing;
    if (options.length > OWN_ROWS)
      return html`<span class="field"><select
        aria-label=${label}
        data-wanted=${wanted}
        aria-disabled=${usable ? nothing : "true"}
        ?disabled=${!usable}
        @change=${(event: Event) => this.choose(event)}
      >${place < 0 ? html`<option value="" selected>${this.none}</option>` : nothing}${options.map(
        (option, index) =>
          html`<option value=${index} ?selected=${index === place} .selected=${index === place}>${option}</option>`,
      )}</select></span>`;
    const now = options[place] ?? this.none;
    const open = this.open && usable;
    return html`<span class="field"><button
        type="button"
        class="open"
        aria-label=${`${label}: ${now}`}
        aria-expanded=${open ? "true" : "false"}
        data-wanted=${wanted}
        aria-disabled=${usable ? "false" : "true"}
        @click=${() => this.fold(!open)}
      >${now}</button></span>${
        open
          ? html`<fieldset class="options" aria-label=${label} @keydown=${(
              event: KeyboardEvent,
            ) => {
              if (!/^(Enter|Escape)$/.test(event.key)) return;
              event.preventDefault();
              this.fold(false);
            }}>${options.map(
              (option, index) => html`<label><input
                  type="radio"
                  name="option"
                  value=${index}
                  .checked=${index === place}
                  @click=${(event: MouseEvent) => {
                    // Not "change": the rows would be gone before it comes. The arrow keys give a click
                    // too, without a finger: then the rows stay.
                    this.choose(event);
                    if (event.detail > 0) this.fold(false);
                  }}
                ><span dir="auto">${option}</span><i></i></label>`,
            )}</fieldset>`
          : nothing
      }`;
  }

  /** After a choice that was not taken over it says again what it was given. */
  protected override updated(_changed: PropertyValues): void {
    const value = this.place < 0 ? "" : String(this.place);
    const list = this.renderRoot.querySelector("select");
    if (list !== null && list.value !== value) list.value = value;
    for (const row of Array.from(
      this.renderRoot.querySelectorAll<HTMLInputElement>(".options input"),
    ))
      row.checked = row.value === value;
  }
}

if (!customElements.get("snugboard-choice")) customElements.define("snugboard-choice", Choice);
