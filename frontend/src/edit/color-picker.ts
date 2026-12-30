// <snugboard-color-picker>: our own colour picker (contract 2.3b, section 3; decision 0038). Ten ready
// colours, a slider for the colour and one for how strong it is, and a field for who knows the code. It
// sends `pick` with `#rrggbb`, and shows every colour as the background really gets it. Red is refused
// with words: it means alarm.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { accentColors } from "../design/look.ts";
import { READY } from "../design/schemes.ts";
import type { ThemeName } from "../design/tokens.ts";
import type { EditWords } from "../i18n/edit.ts";
import { choiceStyles } from "./choice-styles.ts";
import { looksLikeAlarm, NEAR } from "./near-alarm.ts";
import { colorIn, hexOf, namesOf, type Tint, tintOf } from "./tint.ts";

type Range = "color" | "strength";
/**
 * Where the sliders start and end. The colours start after red and end with it, so red is one part and
 * nobody has to cross it. Softer than 10 is grey, which says that something is off.
 */
const ENDS: Readonly<Record<Range, readonly [number, number]>> = {
  color: [25, 380],
  strength: [10, 100],
};
/** Stripes over red, as wide as red is on the slider. */
const STRIPES =
  "repeating-linear-gradient(135deg,var(--sb-surface-page),var(--sb-surface-page) 4px,var(--sb-text-primary) 4px,var(--sb-text-primary) 6px) right/calc(var(--sb-space-4) + (100% - var(--sb-space-7))*.118) no-repeat,";
/** A very dark or light colour, from its code, gets a lightness that shows what the sliders do. */
const [DARKEST, LIGHTEST] = [0.35, 0.7];
/** A finger that moved this far has a direction. */
const SLOP_PX = 8;

/** Chromium and Firefox each want a rule of their own: one of them would refuse a shared one. */
const TRACK = css`
  height: var(--sb-space-6);
  background: var(--track);
  border-radius: var(--sb-radius-control);
`;
/** A light ring in a dark one can be seen on every colour. */
const THUMB = css`
  box-sizing: border-box;
  width: var(--sb-space-7);
  height: var(--sb-space-7);
  background: var(--sb-accent);
  border: var(--sb-space-1) solid white;
  border-radius: var(--sb-radius-round);
  box-shadow: 0 0 0 var(--sb-line-strong) black;
`;
const RANGES = ["color", "strength"] as const;

export class ColorPicker extends LitElement {
  static override properties = {
    color: {},
    theme: {},
    t: { attribute: false },
    disabled: { type: Boolean },
    problem: { state: true },
  };

  /** `#rrggbb`, as it was chosen. */
  declare color: string;
  declare theme: ThemeName;
  declare t: EditWords["look"];
  declare disabled: boolean;
  /** Why the last colour is not used, in words. */
  declare problem: string;
  /** Where the sliders stand. Finer than the code of the colour, that forgets the hue of a grey. The first draw sets it. */
  declare private at: Tint;
  /** The colour that `at` belongs to. */
  private sent = "";
  /** Where a finger went down that has no direction yet. */
  private finger: number | null = null;

  constructor() {
    super();
    this.disabled = false;
    this.problem = "";
  }

  static override styles = [
    ...choiceStyles,
    css`
      :host {
        max-width: calc(var(--sb-height-control) * 10);
      }
      fieldset {
        font-size: var(--sb-font-size-body);
      }
      .face {
        justify-content: center;
        width: var(--sb-height-tap-min);
        min-height: var(--sb-height-tap-min);
        padding: 0;
        border-radius: var(--sb-radius-round);
        /* floor-ok: without it the system may take our colours away, and the words stay */
        forced-color-adjust: none;
      }
      /* Chosen: a ring and a tick, both there without colour too. */
      input:checked + .face {
        border-color: var(--sb-surface-page);
        box-shadow: 0 0 0 var(--sb-line-strong) var(--sb-text-primary);
      }
      input:checked + .face::before {
        margin: 0 0 var(--sb-space-1);
        border-color: currentColor;
      }
      /* Two rows of five. */
      .choices {
        max-width: calc(var(--sb-height-control) * 5);
      }
      #news {
        color: var(--sb-text-primary);
      }
      .name {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        margin-top: var(--sb-space-3);
      }
      input[type="range"] {
        display: block;
        height: var(--sb-height-tap-min);
        /* Room for the ring of the focus: it touches no words. */
        margin: var(--sb-space-2) 0;
        background: transparent;
        border-radius: var(--sb-radius-control);
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
        /* Up and down is for the page. */
        touch-action: pan-y;
        /* floor-ok: without it the system may take our colours away, and the words stay */
        forced-color-adjust: none;
      }
      input::-webkit-slider-runnable-track {
        ${TRACK}
      }
      input::-moz-range-track {
        ${TRACK}
      }
      input::-webkit-slider-thumb {
        -webkit-appearance: none;
        margin-top: calc(var(--sb-space-1) * -1);
        ${THUMB}
      }
      input::-moz-range-thumb {
        ${THUMB}
      }
      summary {
        padding: var(--sb-space-4) 0;
        cursor: pointer;
      }
      #code {
        /* A browser does not hand it down into <details>. */
        box-sizing: border-box;
        border-color: var(--sb-text-secondary);
        /* With less than 16 px an iPhone enlarges the page. */
        font-size: var(--sb-font-size-row-title);
      }
    `,
  ];

  /** Uses a colour, or says why not. The sliders then go back to the one that is used. */
  private send(hex: string, at: Tint = tintOf(hex)): void {
    const red = looksLikeAlarm(hex);
    this.problem = red ? this.t.accentAlarm : "";
    if (!red) {
      this.at = at;
      this.sent = hex;
      if (hex !== this.color) this.dispatchEvent(new CustomEvent<string>("pick", { detail: hex }));
    }
    this.requestUpdate();
  }

  /** The colour with another value of a slider. */
  private moved(name: Range, value: number): Tint {
    const light = Math.min(Math.max(this.at.light, DARKEST), LIGHTEST);
    const { hue, strong } = this.at;
    return name === "color"
      ? { hue: value % 360, strong, light }
      : { hue, strong: value / 100, light };
  }

  private slide(input: HTMLInputElement): void {
    const at = this.moved(input.id as Range, Number(input.value));
    this.send(hexOf(at), at);
  }

  /**
   * The browser moves a slider at once, also under a finger that wants to scroll the page. So a finger
   * chooses only when it went sideways, or when it is lifted.
   */
  private onSlider(event: Event): void {
    const { type, target } = event;
    const { clientX, pointerType } = event as PointerEvent;
    if (type === "pointerdown") this.finger = pointerType === "mouse" ? null : clientX;
    else if (type === "input") {
      if (this.finger === null) this.slide(target as HTMLInputElement);
    } else if (this.finger !== null) {
      if (type === "pointermove" && Math.abs(clientX - this.finger) < SLOP_PX) return;
      this.finger = null;
      // The browser took the finger to scroll: the slider goes back.
      if (type === "pointercancel") this.requestUpdate();
      else this.slide(target as HTMLInputElement);
    }
  }

  private onCode(event: Event): void {
    const hex = colorIn((event.target as HTMLInputElement).value);
    if (hex === null) this.problem = this.t.picker.codeWrong;
    else this.send(hex);
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has("color") || this.color === this.sent) return;
    this.sent = this.color;
    this.at = tintOf(this.color);
    this.problem = "";
  }

  protected override updated(changed: PropertyValues): void {
    const one = (id: string) => this.renderRoot.querySelector(`#${id}`) as HTMLInputElement;
    const { hue, strong } = this.at;
    // What is refused is a part with stripes. A soft red says no alarm.
    const red = looksLikeAlarm(hexOf(this.moved("color", 0)));
    for (const name of RANGES) {
      const input = one(name);
      const [least, most] = ENDS[name];
      // Not a binding: the browser moves the slider too.
      if (this.finger === null)
        input.value = String(name === "strength" ? strong * 100 : hue < NEAR ? hue + 360 : hue);
      const stops: string[] = [];
      for (let part = 0; part <= 12; part += 1) {
        const hex = hexOf(this.moved(name, least + ((most - least) * part) / 12));
        stops.push(
          `${accentColors(this.theme, hex)[0]} calc(var(--sb-space-4) + (100% - var(--sb-space-7))*${part / 12})`,
        );
      }
      input.style.setProperty(
        "--track",
        `${name === "color" && red ? STRIPES : ""}linear-gradient(to right,${stops.join()})`,
      );
    }
    // The text of a person stays until it is a colour.
    if (changed.has("color")) one("code").value = this.color;
    for (const face of this.renderRoot.querySelectorAll<HTMLElement>(".face")) {
      const shown = accentColors(this.theme, face.id);
      face.style.setProperty("background", shown[0] as string);
      face.style.setProperty("color", shown[3] as string);
    }
  }

  private slider(name: Range, words: string): TemplateResult {
    const on = this.onSlider;
    return html`<div class="name"><label for=${name}>${this.t.picker[name]}</label>${
      name === "color" ? html`<strong>${words}</strong>` : nothing
    }</div>
      <input
        id=${name}
        type="range"
        min=${ENDS[name][0]}
        max=${ENDS[name][1]}
        step="5"
        aria-valuetext=${words}
        aria-describedby="striped"
        @input=${on}
        @pointerdown=${on}
        @pointermove=${on}
        @pointerup=${on}
        @pointercancel=${on}
      >`;
  }

  protected override render(): TemplateResult {
    const { color, problem, t } = this;
    const { names, strengths, striped, adjusted, code, codeWrong } = t.picker;
    const [name, strength] = namesOf(this.at);
    const words = `${names[name]}${strength === null ? "" : `, ${strengths[strength]}`}`;
    const own = color.match(/\w\w/g)?.map((part) => Number.parseInt(part, 16));
    const changed = !accentColors(this.theme, color)[0]?.includes(`(${own})`);
    const note = changed ? adjusted : "";
    return html`<fieldset ?disabled=${this.disabled}>
      <legend>${t.accentPick}</legend>
      <div class="choices">${READY.map(
        (ready) => html`<label>
          <input
            type="radio"
            name="ready"
            aria-label=${names[namesOf(tintOf(ready))[0]] as string}
            .checked=${ready === color}
            @change=${() => this.send(ready)}
          >
          <span class="face" id=${ready}></span>
        </label>`,
      )}</div>
      ${this.slider("color", words)}
      <p id="striped">${striped}</p>
      ${this.slider("strength", words)}
      <p id="news" role="status">${problem || note}</p>
      <details>
        <summary>${code}</summary>
        <input
          id="code"
          aria-label=${code}
          aria-describedby="news"
          aria-invalid=${problem === codeWrong ? "true" : nothing}
          autocomplete="off"
          spellcheck="false"
          @change=${this.onCode}
        >
      </details>
    </fieldset>`;
  }
}

if (!customElements.get("snugboard-color-picker")) {
  customElements.define("snugboard-color-picker", ColorPicker);
}
