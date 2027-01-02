// The control card (contract 3.3a): a helper, script, scene, button or automation that somebody chose, as
// one line: the name at the left and what a person operates at the right. On and off is the switch of every
// card. A press says what is true: that Home Assistant took the call, never that a scene is "on". A number
// and a choice only offer what the entity lists, and show what it reports: what a person chose is drawn as a
// choice until it is sent. Names, options, limits and units are hostile input.
import {
  css,
  html,
  nothing,
  type PropertyValues,
  type SVGTemplateResult,
  type TemplateResult,
} from "lit";
import { CAN_BE_CONTROL, domainKey } from "../../data/kinds.ts";
import type { Item } from "../../data/types.ts";
import { optionsOf, rangeOf } from "../../home/control-data.ts";
import { cleanName, parseDecimal } from "../../home/text.ts";
import { messagesFor } from "../../i18n/index.ts";
import { type CONTROL_ICON_PATHS, controlIcon } from "../../icons/control-paths.ts";
import { icon } from "../../icons/icons.ts";
import { cardStyles } from "../base/card-styles.ts";
import type { DeliberateOrigin } from "../base/deliberate-dialog.ts";
import { type Face, ItemCard, originOf, type Toggle } from "../base/item-card.ts";
import type { Notice } from "../base/notice.ts";
import "../base/choice.ts";
import { CONTROL_WORDS, type ControlWords } from "./control-words.ts";

/** As everywhere (cards/base/state-text.ts, which is too much to fetch for this). */
const UNIT_LIMIT = 12;
/** A smaller step has no buttons: a press would hardly change anything. The box takes every number. */
const SMALLEST_STEP = 0.001;

const KINDS: Readonly<Record<string, keyof typeof CONTROL_ICON_PATHS | undefined>> = {
  input_boolean: "flag",
  automation: "automation",
  scene: "scene",
  button: "press",
  input_button: "press",
  number: "number",
  input_number: "number",
  select: "choice",
  input_select: "choice",
};

const stateOf = (item: Item): string => item.entity.state?.value ?? "";

export class ControlCard extends ItemCard {
  static override styles = [
    ...cardStyles,
    css`
      .side {
        flex: 0 1 auto;
        display: flex;
        align-items: center;
        min-width: 0;
        max-width: 100%;
        margin-left: auto;
      }
      /* Every control ends at the same edge, and what is pressed or chosen is equally wide. */
      .side > .btn,
      .group {
        flex: none;
        min-width: calc(var(--sb-height-tap-min) * 2);
      }
      .state {
        margin-right: var(--sb-space-3);
        color: var(--sb-accent-text);
        font-weight: var(--sb-font-weight-strong);
      }
      .btn {
        font-weight: var(--sb-font-weight-strong);
      }
      /* Lower, the value and higher: one shape of three equal parts. */
      .group {
        display: inline-grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
        box-sizing: border-box;
        max-width: 100%;
        min-height: var(--sb-height-tap-min);
        overflow: hidden;
        background: var(--sb-surface-control);
        /* Not a border: that would take from the height of what a finger has to find. */
        box-shadow: inset 0 0 0 var(--sb-line-hairline) var(--sb-line);
        border-radius: var(--sb-radius-control);
      }
      .group > .btn {
        min-height: 0;
        padding: 0;
        background: none;
        border: 0;
        border-radius: 0;
      }
      .group > .btn:focus,
      .box:focus {
        outline-offset: calc(var(--sb-line-ring-width) * -1);
      }
      .group > .btn:first-child {
        border-radius: var(--sb-radius-control) 0 0 var(--sb-radius-control);
      }
      .group > .btn:last-child {
        border-radius: 0 var(--sb-radius-control) var(--sb-radius-control) 0;
      }
      /* As wide as its longest value: that one stands under it, unseen. */
      .value-part {
        position: relative;
        display: grid;
        align-items: center;
        min-width: 0;
        padding: 0 var(--sb-line-strong);
        overflow: hidden;
        font-weight: var(--sb-font-weight-strong);
        text-align: center;
        white-space: nowrap;
      }
      .value-part > span {
        visibility: hidden;
      }
      .box {
        position: absolute;
        top: 0;
        left: 0;
        box-sizing: border-box;
        width: 100%;
        height: 100%;
        margin: 0;
        padding: 0;
        background: none;
        color: inherit;
        border: 0;
        border-radius: 0;
        font: inherit;
        text-align: center;
      }
      .group[data-wanted],
      .group[aria-disabled="true"] {
        box-shadow: none;
        outline: var(--sb-line-hairline) dashed var(--sb-text-primary);
        outline-offset: calc(var(--sb-line-hairline) * -1);
      }
      .group[aria-disabled="true"] {
        background: none;
        outline-color: var(--sb-text-secondary);
        color: var(--sb-text-secondary);
      }
      .side > .btn[aria-disabled="true"] {
        background: none;
        border: var(--sb-line-hairline) dashed var(--sb-text-secondary);
        color: var(--sb-text-secondary);
      }
    `,
  ];

  /**
   * What the last press said stays for its time: the thing itself changes because of the press, and that
   * would take the sentence away at once.
   */
  private kept = false;

  private readonly number = this.wantedValue((value, origin) =>
    this.act(origin, "set_value", { value }),
  );
  /** The place of the choice in the list. It waits a moment: a closed list changes with every arrow key. */
  protected readonly choice = this.wantedValue((place, origin) => {
    const item = this.currentItem();
    const option = item && optionsOf(item.entity)[place];
    return option === undefined || (item && option === stateOf(item))
      ? undefined
      : this.act(origin, "select_option", { option });
  });

  /** Somebody is in the box of the number: then it holds the number alone. */
  private typing = false;

  /** The kind of control, when its own icon says nothing. */
  protected override sign(item: Item): SVGTemplateResult {
    return this.signOr(item, () => {
      const kind = KINDS[this.domain(item)];
      return kind === undefined ? icon("play") : controlIcon(kind);
    });
  }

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
    if (changed.has("itemId")) this.kept = false;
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
        icon: "other",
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
        class="btn"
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
    const whole = (value: number) =>
      unit === "" ? this.plain(value) : `${this.plain(value)} ${unit}`;
    const longest = [range.min, range.max, reported]
      .map(whole)
      .reduce((one, other) => (other.length > one.length ? other : one));
    const turn = (typing: boolean) => {
      this.typing = typing;
      this.requestUpdate();
    };
    return html`<span class="side"><span
        class="group"
        role="group"
        aria-label=${item.name}
        data-wanted=${wanted === null ? nothing : "true"}
        aria-disabled=${usable ? nothing : "true"}
      >${move(-1, t.lower, "remove")}<label class="value-part"><span aria-hidden="true">${longest}</span><input
        type="text"
        class="box"
        inputmode="decimal"
        autocomplete="off"
        aria-label=${unit === "" ? item.name : `${item.name}, ${unit}`}
        aria-disabled=${usable ? nothing : "true"}
        ?readonly=${!usable}
        .value=${this.typing && usable ? this.plain(now) : whole(now)}
        @focus=${() => turn(true)}
        @blur=${() => turn(false)}
        @change=${change}
      ></label>${move(1, t.raise, "add")}</span><span
        class="sr-only"
        role="status"
      >${wanted === null ? nothing : t.setTo(whole(wanted))}</span></span>`;
  }

  protected renderSelect(item: Item): TemplateResult | null {
    const options = optionsOf(item.entity);
    if (options.length === 0) return null;
    const t = this.words;
    const pick = ({ detail }: CustomEvent<{ place: number; event: Event }>) => {
      if (this.canAct() && !this.busy)
        this.choose(detail.place, options.length, originOf(detail.event));
    };
    return html`<snugboard-choice
      label=${item.name}
      .options=${options.map((option) => cleanName(option, 255) ?? t.unnamed)}
      .place=${this.choice.value ?? options.indexOf(stateOf(item))}
      ?wanted=${this.choice.value !== null}
      ?usable=${this.canAct()}
      none=${t.noChoice}
      @choose=${pick}
    ></snugboard-choice>`;
  }

  protected choose(next: number, count: number, origin: DeliberateOrigin): void {
    this.choice.add(0, next - (this.choice.value ?? 0), { min: 0, max: count - 1 }, origin);
  }
}

if (!customElements.get("snugboard-control-card"))
  customElements.define("snugboard-control-card", ControlCard);
