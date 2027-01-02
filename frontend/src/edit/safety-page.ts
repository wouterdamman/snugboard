// <snugboard-edit-safety>: the safety settings of the house (docs/contracts/2.5b-safety.md), for an
// administrator. A file of its own: it is opened a few times in the life of a house. It writes into the
// draft of the editor, and when the integration says that a change makes the house less safe, it shows
// what changes and asks. Names and ids are hostile input and go in as text.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import "../app/shared.ts";
import { modelOf } from "../data/cache.ts";
import { domainKey } from "../data/kinds.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { cleanName } from "../home/text.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { formatDateTime } from "../i18n/format-date.ts";
import type { Language } from "../i18n/messages.ts";
import type { SafetyWords } from "../i18n/safety.ts";
import type { Editor } from "./editor.ts";
import { foldStyles, renderFold } from "./fold.ts";
import { type Layer, SAFETY_LISTS } from "./layers.ts";
import "./pick-list.ts";
import type { Pick } from "./pick-list.ts";
import {
  candidates,
  HOURS,
  HOURS_KEY,
  hoursIn,
  isDetector,
  isSwitch,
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
    foldStyles,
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
      .lost {
        color: var(--sb-attention);
        font-weight: var(--sb-font-weight-strong);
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
      .others {
        margin-top: var(--sb-space-5);
      }
      .question {
        padding: var(--sb-space-5);
        border: var(--sb-line-strong) solid var(--sb-attention);
      }
      .question.calm {
        border-color: var(--sb-line);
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

  private fold(
    key: string,
    title: string,
    count: string,
    body: () => TemplateResult,
  ): TemplateResult {
    return renderFold({
      key,
      title,
      count,
      body,
      open: this.open,
      turn: (now) => (this.open = now),
    });
  }

  /** `kind`: also what it is, because a switch and a script can have the same name. */
  private pickOf(model: HomeModel, item: Item, kind = false): Pick {
    const room = item.roomId === null ? undefined : model.rooms.get(item.roomId);
    const words = firstMessagesFor(this.language);
    return {
      id: item.id,
      name: item.name,
      where: [
        kind ? this.words.kinds[domainKey(item.entity)] : undefined,
        room === undefined ? words.shell.loose : room.name || words.tile.unnamed,
      ]
        .filter(Boolean)
        .join(" \u00b7 "),
    };
  }

  /** What can be chosen, and what is chosen already and is not in the house or not of that kind now. */
  private things(model: HomeModel, list: SafetyList, chosen: readonly string[]): readonly Pick[] {
    const { gone } = this.words;
    const kind = list === "deliberate" || list === "not_asked";
    const picks = candidates(model, list).map((item) => this.pickOf(model, item, kind));
    const known = new Set(picks.map(({ id }) => id));
    const others = chosen
      .filter((id) => !known.has(id))
      .map((id) => {
        const item = model.snapshot.entities.has(id) ? model.items.get(id) : undefined;
        return item === undefined
          ? { id, name: cleanName(id) ?? "", where: gone }
          : this.pickOf(model, item, kind);
      });
    return [...others, ...picks];
  }

  private list(model: HomeModel, list: SafetyList): TemplateResult {
    const chosen = listed(this.editor?.settings ?? {}, list);
    const { title, text } = this.words.lists[list];
    return this.fold(list, title, this.words.chosen(chosen.length), () =>
      this.picks(model, list, chosen, text),
    );
  }

  private picks(
    model: HomeModel,
    list: SafetyList,
    chosen: readonly string[],
    text: string,
  ): TemplateResult {
    return html`<p>${text}</p>
        ${list === "expected" ? this.allDetectors(model, chosen) : nothing}
        ${this.pickList(list, this.things(model, list, chosen), chosen, this.words.lists[list].none)}`;
  }

  private pickList(
    list: SafetyList,
    things: readonly Pick[],
    chosen: readonly string[],
    nothingHere: string,
  ): TemplateResult {
    const words = this.words;
    if (things.length === 0) return html`<p>${nothingHere}</p>`;
    return html`<snugboard-pick-list
      .things=${things}
      .chosen=${chosen}
      ?switches=${this.editor?.view === "setup"}
      ?usable=${this.ready}
      search=${words.search}
      unnamed=${firstMessagesFor(this.language).tile.unnamed}
      none=${words.nothingFound}
      .more=${words.more}
      @pick=${(event: CustomEvent<{ id: string; on: boolean }>) => {
        const { id, on } = event.detail;
        this.change((settings) => withListed(settings, list, [id], on));
      }}
    ></snugboard-pick-list>`;
  }

  /**
   * The last question of the setup: only the list of what asks first (threat T02). It is about switches,
   * buttons and scripts. Blinds, lamps and fans are folded away under it: nothing is left out.
   */
  private setup(editor: Editor, model: HomeModel): TemplateResult {
    const { empty, others, othersText } = this.words.setup;
    const chosen = listed(editor.settings, "deliberate");
    const all = this.things(model, "deliberate", chosen);
    // What is gone from the house has no kind: it stays in the first part.
    const folded = new Set(
      all
        .map(({ id }) => model.items.get(id))
        .filter((item): item is Item => item !== undefined && !isSwitch(item))
        .map(({ id }) => id)
        .filter((id) => model.snapshot.entities.has(id)),
    );
    const rest = all.filter(({ id }) => folded.has(id));
    const first = all.filter(({ id }) => !folded.has(id));
    return html`${this.damaged()}
      ${this.pickList("deliberate", first, chosen, empty)}
      ${
        rest.length === 0
          ? nothing
          : html`<div class="others">${this.fold(
              "others",
              others,
              this.words.chosen(chosen.filter((id) => folded.has(id)).length),
              () => html`<p>${othersText}</p>${this.pickList("deliberate", rest, chosen, empty)}`,
            )}</div>`
      }`;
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

  /** Why everything asks first now, or which copy these came from, and what ends that. */
  private damaged(): TemplateResult | typeof nothing {
    const { lost, copy } = this.words;
    const from = this.editor?.copyFrom;
    if (this.editor?.lost) return html`<p class="lost">${lost.text}</p>`;
    return typeof from === "number"
      ? html`<p class="lost">${copy(formatDateTime(this.language, from))}</p>`
      : nothing;
  }

  private question(editor: Editor): TemplateResult {
    const { lists, lost: gone, old } = this.words;
    // Saving again after they were lost takes nothing away: it says what counts from now on.
    const calm = editor.weaker.join() === "lost";
    const question = calm ? this.words.fresh : this.words.question;
    const items = this.model?.items;
    const lines = editor.weaker.map((what) => {
      const one = lessSafe(what);
      if (one !== null)
        return lists[one.list].less(items?.get(one.id)?.name ?? cleanName(one.id) ?? "");
      // Something that this page does not know yet is still something that gets less safe.
      if (what === "lost") return gone.less;
      return what === HOURS_KEY ? old.less(hoursIn(editor.settings)) : (cleanName(what) ?? "");
    });
    return html`<section
      class="question ${calm ? "calm" : ""}"
      aria-labelledby="question"
      @keydown=${(event: KeyboardEvent) => {
        if (event.key !== "Escape") return;
        // It is the answer no, and not the way out of the page around it.
        event.stopPropagation();
        void editor.agree(false);
      }}
    >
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
    // Back to the lists, also after a save that did not work: the first one, because the button is gone.
    const back = !asking && this.asked && this.ready;
    // In the setup that is the title of the question, in the page around this one.
    const root = this.editor?.view === "setup" ? this.getRootNode() : this.renderRoot;
    if (back) (root as ShadowRoot).querySelector<HTMLElement>(".part, #step")?.focus();
    // While it is saved the lists are there and cannot be used yet: the focus waits.
    if (asking || back) this.asked = asking;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, model } = this;
    if (editor === null || model === undefined) return nothing;
    if (editor.phase === "asking") return this.question(editor);
    // While it reads there is nothing to show: an empty list would say that nothing is chosen.
    if (editor.phase === "opening") return nothing;
    if (editor.view === "setup") return this.setup(editor, model);
    return html`${this.damaged()}<p>${this.words.intro}</p>
      ${SAFETY_LISTS.map((list) => this.list(model, list))}
      ${this.oldPart()}`;
  }
}

if (!customElements.get("snugboard-edit-safety"))
  customElements.define("snugboard-edit-safety", EditSafety);
