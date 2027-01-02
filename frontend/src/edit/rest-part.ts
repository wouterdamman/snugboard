// <snugboard-edit-rest>: the part of the gear menu about a tablet on the wall (docs/contracts/3.3e-rest.md, section 1).
// Everything but the temperature belongs to this device and is kept at once, as the type of the screen is. Names of
// sensors are hostile input: text only.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import "../app/shared.ts";
import { modelOf } from "../data/cache.ts";
import { switchStyles } from "../design/row-styles.ts";
import type { HomeSnapshot } from "../home/types.ts";
import type { Language } from "../i18n/messages.ts";
import {
  DAY_CHOICES,
  keepRest,
  NIGHT_CHOICES,
  type RestTimes,
  readRest,
} from "../modules/kept-rest.ts";
import { choiceStyles } from "./choice-styles.ts";
import type { Editor } from "./editor.ts";
import { type Layer, mapOf, own, put } from "./layers.ts";
import { pickStyles, renderSwitch } from "./picks.ts";
import { EDIT_REST_WORDS } from "./rest-words.ts";

const insideOf = (layer: Layer) => own(mapOf(own(mapOf(own(layer, "modules")), "rest")), "inside");

const clock = (minute: number) =>
  [Math.floor(minute / 60), minute % 60].map((part) => `0${part}`.slice(-2)).join(":");

export class EditRest extends LitElement {
  static override properties = {
    // The same object with something else in it.
    editor: { attribute: false, hasChanged: () => true },
    home: { attribute: false },
    language: {},
    times: { state: true },
  };

  declare editor: Editor | null;
  declare home: HomeSnapshot | undefined;
  declare language: Language;
  declare private times: RestTimes;

  constructor() {
    super();
    this.language = "en";
    this.times = readRest();
  }

  static override styles = [
    ...choiceStyles,
    switchStyles,
    pickStyles,
    css`
      :host {
        display: block;
      }
      .fields {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(calc(var(--sb-font-size-body) * 11), 1fr));
        grid-gap: 0 var(--sb-space-3);
        margin-bottom: var(--sb-space-3);
      }
      .field {
        display: block;
        min-width: 0;
        margin: var(--sb-space-3) 0 0;
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-strong);
      }
      .field > input,
      select {
        position: static;
        display: block;
        box-sizing: border-box;
        width: 100%;
        height: auto;
        min-height: var(--sb-height-control);
        margin: var(--sb-space-1) 0 0;
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-text-secondary);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-weight: var(--sb-font-weight-regular);
        opacity: 1;
      }
      /* The arrow of a choice as it is everywhere (cards/base/choice.ts): as far from its edge as the words. */
      select {
        padding-right: var(--sb-space-7);
        text-overflow: ellipsis;
        cursor: pointer;
        -webkit-appearance: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        appearance: none;
      }
      .pick {
        position: relative;
        display: block;
      }
      .pick::after {
        content: "";
        position: absolute;
        top: 50%;
        right: var(--sb-space-4);
        width: var(--sb-space-2);
        height: var(--sb-space-2);
        margin-top: calc(var(--sb-space-2) * -0.5);
        border: solid var(--sb-text-secondary);
        border-width: 0 var(--sb-line-strong) var(--sb-line-strong) 0;
        transform: rotate(45deg);
        pointer-events: none;
      }
      /* A black sign of the browser, which nobody sees on a dark background. Its place still opens the list. */
      input::-webkit-calendar-picker-indicator {
        opacity: 0;
      }
      .note {
        margin-top: var(--sb-space-2);
      }
      .last {
        margin-top: var(--sb-space-3);
      }
    `,
  ];

  private keep(change: Partial<RestTimes>): void {
    const t = EDIT_REST_WORDS[this.language];
    this.times = { ...this.times, ...change };
    this.editor?.say(keepRest(this.times) ? t.kept : t.notKept);
    void this.tell();
  }

  /** The page goes to rest from now on, with other times, or not any more. */
  private async tell(): Promise<void> {
    let page: Element | null = this;
    // The root of the page is the last one that is ours.
    while (page !== null && !("sourceNow" in page))
      page = (page.getRootNode() as Partial<ShadowRoot>).host ?? null;
    if (page === null) return;
    if (this.times.on) (await import("../app/at-rest.ts")).restOn(page as unknown as HTMLElement);
    else page.shadowRoot?.querySelector("snugboard-rest")?.remove();
  }

  private idle(key: "day" | "night", word: string, choices: readonly number[]): TemplateResult {
    const t = EDIT_REST_WORDS[this.language];
    const now = this.times[key];
    const all = choices.includes(now) ? choices : [...choices, now].sort((a, b) => a - b);
    return html`<label class="field">${word}<span class="pick"><select
      name=${key}
      @change=${(event: Event) =>
        this.keep({ [key]: Number((event.target as HTMLSelectElement).value) })}
    >${all.map(
      (count) =>
        html`<option value=${count} ?selected=${count === now}>${count === 0.5 ? t.seconds : t.long(count)}</option>`,
    )}</select></span></label>`;
  }

  private field(key: "from" | "to", word: string): TemplateResult {
    return html`<label class="field">${word}<input
      type="time"
      name=${key}
      required
      .value=${clock(this.times[key])}
      @change=${(event: Event) => {
        const [hh = Number.NaN, mm = Number.NaN] = (event.target as HTMLInputElement).value
          .split(":")
          .map(Number);
        const minute = hh * 60 + mm;
        // Cleared: what it was stays.
        if (minute >= 0 && minute < 24 * 60) this.keep({ [key]: minute });
        else this.requestUpdate();
      }}
    ></label>`;
  }

  /** One sensor that a person chooses: nobody can tell from a name which one says how warm the home is. */
  private inside(editor: Editor): TemplateResult {
    const t = EDIT_REST_WORDS[this.language];
    const { home } = this;
    const model = home === undefined || home.freshness === "loading" ? null : modelOf(home);
    const sensors = Array.from(model?.items.values() ?? []).filter(
      ({ kind, entity }) => kind === "temperature" && entity.domain === "sensor" && !entity.hidden,
    );
    const below = insideOf(editor.below);
    const now = insideOf(editor.settings) ?? below;
    const here = sensors.some(({ id }) => id === now);
    return html`<label class="field">${t.inside}<span class="pick"><select
        name="inside"
        aria-describedby="inside-note"
        ?disabled=${editor.phase !== "editing"}
        @change=${(event: Event) => {
          const id = (event.target as HTMLSelectElement).value;
          editor.say(null);
          editor.change((settings, under) => {
            const modules = mapOf(own(settings, "modules"));
            const rest = mapOf(own(modules, "rest"));
            const next = id === "" || id === insideOf(under) ? undefined : id;
            return put(settings, "modules", put(modules, "rest", put(rest, "inside", next)));
          });
        }}
      >
        ${below === undefined ? html`<option value="" ?selected=${now === undefined}>${t.none}</option>` : nothing}
        ${typeof now === "string" && !here ? html`<option value=${now} selected>${now} (${t.gone})</option>` : nothing}
        ${sensors.map(
          ({ id, name, roomId }) =>
            html`<option value=${id} ?selected=${id === now}>${name}${
              roomId === null ? "" : ` (${model?.rooms.get(roomId)?.name ?? ""})`
            }</option>`,
        )}
      </select></span></label>
      <p class="note" id="inside-note">${t.insideNote}</p>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, times } = this;
    if (editor === null) return nothing;
    const t = EDIT_REST_WORDS[this.language];
    return html`<fieldset>
      <legend>${t.title}</legend>
      <p>${t.text}</p>
      <div class="rows">${renderSwitch("rest", t.on, "", times.on, (on) => this.keep({ on }))}</div>
      ${
        times.on
          ? html`<div class="fields">
                ${this.idle("day", t.day, DAY_CHOICES)}${this.idle("night", t.night, NIGHT_CHOICES)}
                ${this.field("from", t.from)}${this.field("to", t.to)}
              </div>
              ${this.inside(editor)}
              <p class="last">${t.screen}</p>`
          : nothing
      }
    </fieldset>`;
  }
}

if (!customElements.get("snugboard-edit-rest"))
  customElements.define("snugboard-edit-rest", EditRest);
