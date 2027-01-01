// The control card (contract 3.3a): a helper, script, scene, button or automation that somebody chose, as
// one line: the name at the left and what a person operates at the right. On and off is the switch of every
// card. A press says what is true: that Home Assistant took the call, never that a scene is "on". A number
// and a choice only offer what the entity lists, and show what it reports: what a person chose is drawn as a
// choice until it is sent. Names, options, limits and units are hostile input.
import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { CAN_BE_CONTROL, domainKey } from "../../data/kinds.ts";
import type { Item } from "../../data/types.ts";
import { optionsOf, rangeOf } from "../../home/control-data.ts";
import { cleanName, parseDecimal } from "../../home/text.ts";
import { messagesFor } from "../../i18n/index.ts";
import { icon } from "../../icons/icons.ts";
import { cardStyles } from "../base/card-styles.ts";
import type { DeliberateOrigin } from "../base/deliberate-dialog.ts";
import { type Face, ItemCard, originOf, type Toggle } from "../base/item-card.ts";
import type { Notice } from "../base/notice.ts";
import { CONTROL_WORDS, type ControlWords } from "./control-words.ts";

/** As everywhere (cards/base/state-text.ts, which is too much to fetch for this). */
const UNIT_LIMIT = 12;
/** A smaller step has no buttons: a press would hardly change anything. The box takes every number. */
const SMALLEST_STEP = 0.001;
/** So many options are rows of our own, under the line. More are the list of the browser (decision 0048). */
const OWN_ROWS = 8;

const stateOf = (item: Item): string => item.entity.state?.value ?? "";

export class ControlCard extends ItemCard {
  static override styles = [
    ...cardStyles,
    css`
      .line > .name {
        flex: 1 1 0;
        min-width: min-content;
        max-width: 100%;
        margin-right: var(--sb-space-3);
      }
      .side {
        flex: 0 1 auto;
        display: flex;
        align-items: center;
        justify-content: flex-end;
        min-width: 0;
        max-width: 100%;
        margin: var(--sb-space-1) 0 var(--sb-space-1) auto;
      }
      .side > .btn {
        flex: none;
        min-width: var(--sb-height-row-large);
      }
      .side > .step {
        min-width: var(--sb-height-tap-min);
        padding: 0;
      }
      .state {
        color: var(--sb-accent-text);
        font-weight: var(--sb-font-weight-strong);
      }
      .box,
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
      .box {
        text-align: center;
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
        min-width: 0;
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
      .side [aria-disabled="true"] {
        background: transparent;
        border: var(--sb-line-hairline) dashed var(--sb-text-secondary);
        color: var(--sb-text-secondary);
        cursor: default;
      }
      .side > * {
        margin: 0;
      }
      .side > * + * {
        margin-left: var(--sb-space-2);
      }
      .unit {
        color: var(--sb-text-secondary);
      }
    `,
  ];

  /**
   * What the last press said stays for its time: the thing itself changes because of the press, and that
   * would take the sentence away at once.
   */
  private kept = false;
  /** The options of a short choice are on the screen. */
  private unfolded = false;

  private readonly number = this.wantedValue((value, origin) =>
    this.act(origin, "set_value", { value }),
  );
  /** The place of the choice in the list. It waits a moment: a closed list changes with every arrow key. */
  private readonly choice = this.wantedValue((place, origin) => {
    const item = this.currentItem();
    const option = item && optionsOf(item.entity)[place];
    return option === undefined || (item && option === stateOf(item))
      ? undefined
      : this.act(origin, "select_option", { option });
  });

  private get words(): ControlWords {
    return CONTROL_WORDS[this.language === "nl" ? "nl" : "en"];
  }

  private domain(item: Item): string {
    return domainKey(item.entity);
  }

  /** A button that was never used reports nothing yet, and can be pressed. */
  override currentNotice(): Notice | null {
    const notice = super.currentNotice();
    return notice === "silent" && this.currentItem()?.report === "unused" ? null : notice;
  }

  protected override isSilent(item: Item): boolean {
    if (item.report === "unused") return false;
    return item.report !== "live" || (this.switches(item) && !/^(on|off)$/.test(stateOf(item)));
  }

  private switches(item: Item): boolean {
    return /^(input_boolean|automation|script)$/.test(this.domain(item));
  }

  protected override hasHistory(): boolean {
    return false;
  }

  protected override say(text: string | null): void {
    if (text === null && this.kept && !this.busy) return;
    super.say(text);
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("itemId")) this.kept = this.unfolded = false;
    super.willUpdate(changed);
  }

  override disconnectedCallback(): void {
    this.kept = false;
    super.disconnectedCallback();
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.common;
    const on = stateOf(item) === "on";
    if (this.domain(item) === "script")
      return {
        icon: "play",
        word: on ? this.words.running : this.words.ready,
        tone: on ? "active" : "idle",
      };
    if (this.switches(item))
      return {
        icon: on ? "toggle-on" : "toggle-off",
        word: on ? t.on : t.off,
        tone: on ? "active" : "idle",
      };
    const known = cleanName(stateOf(item), 255) ?? "";
    // The state of a scene and a button is only the moment of the last use.
    return {
      icon: "other",
      word: /number|select/.test(this.domain(item)) ? known : "",
      tone: "idle",
    };
  }

  protected override toggle(item: Item): Toggle | null {
    if (!this.switches(item) || this.domain(item) === "script") return null;
    const on = stateOf(item) === "on";
    return {
      on,
      text: this.face(item).word,
      press: (event) => void this.act(event, on ? "turn_off" : "turn_on"),
    };
  }

  protected override operated(item: Item, face: Face): TemplateResult | null {
    const domain = this.domain(item);
    // The kind comes from the model, and the list of domains is there too: nothing else gets a control.
    if (!CAN_BE_CONTROL.test(domain)) return null;
    const t = this.words;
    switch (domain) {
      case "script":
        return stateOf(item) === "on"
          ? html`<span class="side"><span class="state">${t.running}</span>${this.press(item, t.stop, "turn_off")}</span>`
          : html`<span class="side">${this.press(item, t.run, "turn_on")}</span>`;
      case "scene":
        return html`<span class="side">${this.press(item, t.use, "turn_on")}</span>`;
      case "button":
      case "input_button":
        return html`<span class="side">${this.press(item, t.press, "press")}</span>`;
      case "number":
      case "input_number":
        return this.renderNumber(item);
      case "select":
      case "input_select":
        return this.renderSelect(item);
      default:
        return super.operated(item, face);
    }
  }

  private press(item: Item, word: string, service: string): TemplateResult {
    const usable = this.canAct() && !this.busy;
    return html`<button
      type="button"
      class="btn"
      data-service=${service}
      aria-label=${`${word}: ${item.name}`}
      aria-disabled=${usable ? "false" : "true"}
      @click=${(event: Event) => {
        if (usable) void this.sendPress(event, service);
      }}
    >${word}</button>`;
  }

  private async sendPress(event: Event, service: string): Promise<void> {
    this.kept = false;
    const result = await this.act(event, service);
    if (result === undefined) return;
    if (result === "done") this.say(this.words.sent);
    this.kept = result !== "cancelled";
  }

  /** As a person types it: no signs between the thousands, and the decimal sign of the language. */
  private plain(value: number): string {
    const text = String(value);
    return this.language === "nl" ? text.replace(".", ",") : text;
  }

  private renderNumber(item: Item): TemplateResult | null {
    const range = rangeOf(item.entity);
    const reported = parseDecimal(stateOf(item));
    if (range === null || reported === null) return null;
    const t = this.words;
    const given = item.entity.state?.attributes.get("step");
    const step = typeof given === "number" && given >= SMALLEST_STEP ? given : null;
    const wanted = this.number.value;
    const now = wanted ?? reported;
    const usable = this.canAct();
    const unit =
      cleanName(item.entity.state?.attributes.get("unit_of_measurement"), UNIT_LIMIT) ?? "";
    const move = (by: 1 | -1, word: string, sign: "add" | "remove") => {
      if (step === null) return nothing;
      const able = usable && (by > 0 ? now < range.max : now > range.min);
      return html`<button
        type="button"
        class="btn step"
        aria-label=${`${word}: ${item.name}`}
        aria-disabled=${able ? "false" : "true"}
        @click=${(event: Event) => {
          if (able) this.number.add(reported, by * step, range, originOf(event));
        }}
      >${icon(sign)}</button>`;
    };
    const change = (event: Event) => {
      const box = event.target as HTMLInputElement;
      const typed = parseDecimal(box.value.trim().replace(",", "."));
      // What was not sent does not stay in the box.
      box.value = this.plain(reported);
      if (!this.canAct() || typed === reported) return;
      if (typed === null || typed < range.min || typed > range.max)
        this.say(t.between(this.plain(range.min), this.plain(range.max)));
      else void this.act(originOf(event), "set_value", { value: typed });
    };
    const size = Math.max(
      ...[range.min, range.max, reported].map((value) => this.plain(value).length),
      3,
    );
    return html`<span class="side" role="group" aria-label=${item.name}>${move(-1, t.lower, "remove")}<input
        type="text"
        class="box"
        inputmode="decimal"
        autocomplete="off"
        size=${Math.min(size, 8)}
        aria-label=${unit === "" ? item.name : `${item.name}, ${unit}`}
        data-wanted=${wanted === null ? nothing : "true"}
        aria-disabled=${usable ? nothing : "true"}
        ?readonly=${!usable}
        .value=${this.plain(now)}
        @change=${change}
      >${unit === "" ? nothing : html`<span class="unit" aria-hidden="true">${unit}</span>`}${move(1, t.raise, "add")}<span
        class="sr-only"
        role="status"
      >${wanted === null ? nothing : t.setTo(`${this.plain(wanted)} ${unit}`)}</span></span>`;
  }

  private renderSelect(item: Item): TemplateResult | null {
    const options = optionsOf(item.entity);
    if (options.length === 0) return null;
    const t = this.words;
    const usable = this.canAct();
    const place = this.choice.value ?? options.indexOf(stateOf(item));
    const word = (option: string | undefined) => cleanName(option, 255) ?? t.unnamed;
    const wanted = this.choice.value === null ? nothing : "true";
    const pick = (event: Event) => {
      const { value } = event.target as HTMLInputElement | HTMLSelectElement;
      // What is not taken over does not stay on the screen: see updated().
      if (!this.canAct() || this.busy || value === "") this.requestUpdate();
      else this.choose(Number(value), options.length, originOf(event));
    };
    if (options.length > OWN_ROWS)
      return html`<span class="side"><span class="field"><select
        aria-label=${item.name}
        data-wanted=${wanted}
        aria-disabled=${usable ? nothing : "true"}
        ?disabled=${!usable}
        @change=${pick}
      >${place < 0 ? html`<option value="" selected>${t.noChoice}</option>` : nothing}${options.map(
        (option, index) =>
          html`<option value=${index} ?selected=${index === place} .selected=${index === place}>${word(option)}</option>`,
      )}</select></span></span>`;
    const now = place < 0 ? t.noChoice : word(options[place]);
    const open = this.unfolded && usable;
    return html`<span class="side"><span class="field"><button
        type="button"
        class="open"
        aria-label=${`${item.name}: ${now}`}
        aria-expanded=${open ? "true" : "false"}
        data-wanted=${wanted}
        aria-disabled=${usable ? "false" : "true"}
        @click=${() => this.fold(!open)}
      >${now}</button></span></span>${
        open
          ? html`<fieldset class="options" aria-label=${item.name} @keydown=${(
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
                    pick(event);
                    if (event.detail > 0) this.fold(false);
                  }}
                ><span dir="auto">${word(option)}</span><i></i></label>`,
            )}</fieldset>`
          : nothing
      }`;
  }

  /** Shows the options or puts them away. The focus goes to the one that is chosen, and back to the field. */
  private fold(open: boolean): void {
    if (open && !this.canAct()) return;
    this.unfolded = open;
    this.requestUpdate();
    void this.updateComplete.then(() => {
      const root = this.renderRoot;
      const to = open
        ? (root.querySelector<HTMLElement>(".options input:checked") ??
          root.querySelector<HTMLElement>(".options input"))
        : root.querySelector<HTMLElement>(".open");
      to?.focus();
    });
  }

  private choose(next: number, count: number, origin: DeliberateOrigin): void {
    this.choice.add(0, next - (this.choice.value ?? 0), { min: 0, max: count - 1 }, origin);
  }

  /** After a choice that was not taken over, the list must say what Home Assistant says. */
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const item = this.currentItem();
    if (item === undefined || !/select/.test(this.domain(item))) return;
    const place = this.choice.value ?? optionsOf(item.entity).indexOf(stateOf(item));
    const value = place < 0 ? "" : String(place);
    const list = this.renderRoot.querySelector("select");
    if (list !== null && list.value !== value) list.value = value;
    for (const row of Array.from(
      this.renderRoot.querySelectorAll<HTMLInputElement>(".options input"),
    ))
      row.checked = row.value === value;
  }
}

if (!customElements.get("snugboard-control-card"))
  customElements.define("snugboard-control-card", ControlCard);
