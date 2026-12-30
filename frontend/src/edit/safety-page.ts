// <snugboard-edit-safety>: the safety settings of the house (docs/contracts/2.5b-safety.md), for an
// administrator. A file of its own: it is opened a few times in the life of a house. It writes into the
// draft of the editor, and when the integration says that a change makes the house less safe, it shows
// what changes and asks. Names and ids are hostile input and go in as text.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import "../app/shared.ts";
import { modelOf } from "../data/cache.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { cleanName } from "../home/text.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language } from "../i18n/messages.ts";
import type { SafetyWords } from "../i18n/safety.ts";
import type { Editor } from "./editor.ts";
import { type Layer, SAFETY_LISTS } from "./layers.ts";
import "./pick-list.ts";
import type { Pick } from "./pick-list.ts";
import {
  candidates,
  HOURS,
  HOURS_KEY,
  hoursIn,
  isDetector,
  lessSafe,
  listed,
  type SafetyList,
  withHours,
  withListed,
} from "./safety.ts";

/** The answer "yes" is not taken from a press that was still going on when the question appeared. */
const QUESTION_WAIT_MS = 800;

export class EditSafety extends LitElement {
  static override properties = {
    // The same object with something else in it: the shell draws only when it changed.
    editor: { attribute: false, hasChanged: () => true },
    home: { attribute: false },
    language: {},
    words: { attribute: false },
    open: { state: true },
  };

  declare editor: Editor | null;
  declare home: HomeSnapshot | undefined;
  declare language: Language;
  declare words: SafetyWords;
  /** The parts that are open. */
  declare private open: ReadonlySet<string>;
  private asked = false;
  private askedAt = 0;

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
    this.open = new Set();
  }

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      :host {
        display: block;
        max-width: calc(var(--sb-height-tile-tablet) * 6);
      }
      p,
      li {
        margin: 0 0 var(--sb-space-3);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-body);
        overflow-wrap: anywhere;
      }
      h2 {
        margin: 0;
        font-size: inherit;
        font-weight: inherit;
      }
      section {
        margin: 0 0 var(--sb-space-3);
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .part {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        min-height: var(--sb-height-row);
        padding: var(--sb-space-3) var(--sb-space-4);
        background: none;
        color: var(--sb-text-primary);
        border: 0;
        border-radius: var(--sb-radius-card);
        font: inherit;
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
        text-align: start;
        cursor: pointer;
      }
      .part > span {
        min-width: 0;
        overflow-wrap: anywhere;
      }
      /* An arrow that turns: the word next to it says what is chosen, also when the part is closed. */
      .part::after {
        content: "";
        flex: none;
        width: var(--sb-space-2);
        height: var(--sb-space-2);
        margin: 0 var(--sb-space-1);
        border: solid var(--sb-text-secondary);
        border-width: 0 var(--sb-line-strong) var(--sb-line-strong) 0;
        transform: rotate(45deg);
      }
      .part[aria-expanded="true"]::after {
        transform: rotate(-135deg);
      }
      .count {
        flex: 1 1 auto;
        margin: 0 var(--sb-space-3);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-regular);
        text-align: end;
      }
      .inside {
        padding: 0 var(--sb-space-4) var(--sb-space-4);
      }
      .button {
        min-height: var(--sb-height-control);
        margin: 0 var(--sb-space-3) var(--sb-space-3) 0;
        padding: var(--sb-space-1) var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-size: var(--sb-font-size-body);
        cursor: pointer;
      }
      [aria-disabled="true"] {
        color: var(--sb-text-muted);
        cursor: default;
      }
      .hours {
        display: flex;
        flex-wrap: wrap;
        padding: 0;
        margin: calc(var(--sb-space-2) * -1) 0 0 calc(var(--sb-space-2) * -1);
      }
      .hours label {
        position: relative;
        margin: var(--sb-space-2) 0 0 var(--sb-space-2);
      }
      .hours input {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        opacity: 0;
        cursor: pointer;
      }
      .face {
        display: flex;
        align-items: center;
        min-height: var(--sb-height-control);
        padding: var(--sb-space-1) var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-strong) solid transparent;
        border-radius: var(--sb-radius-control);
        font-size: var(--sb-font-size-body);
      }
      input:checked + .face {
        border-color: var(--sb-accent);
        font-weight: var(--sb-font-weight-strong);
      }
      input:checked + .face::before {
        content: "";
        flex: none;
        width: var(--sb-space-1);
        height: var(--sb-space-3);
        margin: calc(var(--sb-space-1) * -1) var(--sb-space-3) 0 var(--sb-space-1);
        border: solid var(--sb-accent-text);
        border-width: 0 var(--sb-line-strong) var(--sb-line-strong) 0;
        transform: rotate(45deg);
      }
      input:focus + .face {
        outline: var(--sb-line-ring-width) solid var(--sb-focus);
        outline-offset: var(--sb-line-ring-offset);
      }
      input:focus:not(:focus-visible) + .face {
        outline: none;
      }
      .question {
        padding: var(--sb-space-5);
        border: var(--sb-line-strong) solid var(--sb-attention);
      }
      .question h2 {
        margin-bottom: var(--sb-space-3);
        font-size: var(--sb-font-size-page-title);
        font-weight: var(--sb-font-weight-light);
      }
      .question ul {
        margin: 0 0 var(--sb-space-4);
        padding: 0 0 0 var(--sb-space-5);
      }
      .question li {
        color: var(--sb-text-primary);
      }
    `,
  ];

  private get ready(): boolean {
    return this.editor?.phase === "editing";
  }

  /** The house as it is now. The draft shows in the lists, not in the house. */
  private get model(): HomeModel | undefined {
    const { home } = this;
    return home === undefined || home.freshness === "loading" ? undefined : modelOf(home);
  }

  private change(next: (settings: Layer) => Layer): void {
    if (!this.ready) return;
    this.editor?.say(null);
    this.editor?.change(next);
  }

  private turn(part: string): void {
    const open = new Set(this.open);
    if (!open.delete(part)) open.add(part);
    this.open = open;
  }

  private fold(
    key: string,
    title: string,
    count: string,
    body: () => TemplateResult,
  ): TemplateResult {
    const open = this.open.has(key);
    return html`<section data-part=${key}>
      <h2><button
        type="button"
        class="part"
        aria-expanded=${open ? "true" : "false"}
        @click=${() => this.turn(key)}
      ><span>${title}</span><span class="count">${count}</span></button></h2>
      ${open ? html`<div class="inside">${body()}</div>` : nothing}
    </section>`;
  }

  private pickOf(model: HomeModel, item: Item): Pick {
    const room = item.roomId === null ? undefined : model.rooms.get(item.roomId);
    const words = firstMessagesFor(this.language);
    return {
      id: item.id,
      name: item.name,
      where: room === undefined ? words.shell.loose : room.name || words.tile.unnamed,
    };
  }

  /** What can be chosen, and what is chosen already and is not in the house or not of that kind now. */
  private things(model: HomeModel, list: SafetyList, chosen: readonly string[]): readonly Pick[] {
    const { gone } = this.words;
    const picks = candidates(model, list).map((item) => this.pickOf(model, item));
    const known = new Set(picks.map(({ id }) => id));
    const others = chosen
      .filter((id) => !known.has(id))
      .map((id) => {
        const item = model.snapshot.entities.has(id) ? model.items.get(id) : undefined;
        return item === undefined
          ? { id, name: cleanName(id) ?? "", where: gone }
          : this.pickOf(model, item);
      });
    return [...others, ...picks];
  }

  private list(model: HomeModel, list: SafetyList): TemplateResult {
    const words = this.words;
    const t = words.lists[list];
    const chosen = listed(this.editor?.settings ?? {}, list);
    return this.fold(list, t.title, words.chosen(chosen.length), () => {
      const things = this.things(model, list, chosen);
      return html`<p>${t.text}</p>
        ${list === "expected" ? this.allDetectors(model, chosen) : nothing}
        ${
          things.length === 0
            ? html`<p>${t.none}</p>`
            : html`<snugboard-pick-list
                .things=${things}
                .chosen=${chosen}
                ?usable=${this.ready}
                search=${words.search}
                unnamed=${firstMessagesFor(this.language).tile.unnamed}
                none=${words.nothingFound}
                .more=${words.more}
                @pick=${(event: CustomEvent<{ id: string; on: boolean }>) => {
                  const { id, on } = event.detail;
                  this.change((settings) => withListed(settings, list, [id], on));
                }}
              ></snugboard-pick-list>`
        }`;
    });
  }

  /** A house has many detectors, and the point is to have all of them. */
  private allDetectors(
    model: HomeModel,
    chosen: readonly string[],
  ): TemplateResult | typeof nothing {
    const all = candidates(model, "expected")
      .filter(isDetector)
      .map(({ id }) => id);
    if (all.length === 0) return nothing;
    const done = all.every((id) => chosen.includes(id));
    return html`<button
      type="button"
      class="button all"
      aria-disabled=${done || !this.ready ? "true" : nothing}
      @click=${() => {
        if (done || !this.ready) return;
        this.change((settings) => withListed(settings, "expected", all, true));
        this.editor?.say(this.words.allChosen);
      }}
    >${this.words.allDetectors(all.length)}</button>`;
  }

  private oldPart(): TemplateResult {
    const t = this.words.old;
    const now = hoursIn(this.editor?.settings ?? {});
    // Somebody can have stored a number that is not one of ours.
    const options = HOURS.includes(now) ? HOURS : [...HOURS, now].sort((a, b) => a - b);
    return this.fold(HOURS_KEY, t.title, t.option(now), () => {
      return html`<p>${t.text}</p>
        <div class="hours" role="radiogroup" aria-label=${t.title}>${options.map(
          (value) => html`<label>
            <input
              type="radio"
              name="hours"
              .checked=${value === now}
              ?disabled=${!this.ready}
              @change=${() => this.change((settings) => withHours(settings, value))}
            >
            <span class="face">${t.option(value)}</span>
          </label>`,
        )}</div>`;
    });
  }

  private question(editor: Editor): TemplateResult {
    const { lists, old, question } = this.words;
    const items = this.model?.items;
    const lines = editor.weaker.map((what) => {
      const one = lessSafe(what);
      if (one !== null)
        return lists[one.list].less(items?.get(one.id)?.name ?? cleanName(one.id) ?? "");
      // Something that this page does not know yet is still something that gets less safe.
      return what === HOURS_KEY ? old.less(hoursIn(editor.settings)) : (cleanName(what) ?? "");
    });
    return html`<section class="question" aria-labelledby="question">
      <h2 id="question" tabindex="-1">${question.title}</h2>
      <p>${question.text}</p>
      <ul>${lines.map((line) => html`<li dir="auto">${line}</li>`)}</ul>
      <button type="button" class="button no" @click=${() => void editor.agree(false)}>${question.no}</button>
      <button
        type="button"
        class="button yes"
        @click=${() => {
          if (performance.now() - this.askedAt >= QUESTION_WAIT_MS) void editor.agree(true);
        }}
      >${question.yes}</button>
    </section>`;
  }

  protected override updated(_changed: PropertyValues): void {
    const asking = this.editor?.phase === "asking";
    if (asking && !this.asked) {
      this.askedAt = performance.now();
      this.renderRoot.querySelector<HTMLElement>("#question")?.focus();
    }
    // Back to the lists: the first one, because the button is gone.
    if (!asking && this.asked && this.ready)
      this.renderRoot.querySelector<HTMLElement>(".part")?.focus();
    this.asked = asking;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, model } = this;
    if (editor === null || model === undefined) return nothing;
    if (editor.phase === "asking") return this.question(editor);
    // While it reads there is nothing to show: an empty list would say that nothing is chosen.
    if (editor.phase === "opening") return nothing;
    return html`<p>${this.words.intro}</p>
      ${SAFETY_LISTS.map((list) => this.list(model, list))}
      ${this.oldPart()}`;
  }
}

if (!customElements.get("snugboard-edit-safety"))
  customElements.define("snugboard-edit-safety", EditSafety);
