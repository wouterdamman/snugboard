// <snugboard-edit-file>: settings into a file, and a file into the settings (docs/contracts/2.7b-file-page.md).
// The integration makes the file and is the only one that reads one: this page sends the text as it came
// and shows what it would change. That goes into the draft of the editor, so nothing is kept before Done.
// Everything in a file is hostile input (threat T31) and goes in as text.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import "../app/shared.ts";
import { renderName } from "../cards/base/text.ts";
import { modelOf } from "../data/cache.ts";
import type { HomeModel } from "../data/types.ts";
import { cleanName } from "../home/text.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { editWords } from "../i18n/edit.ts";
import type { FileWords } from "../i18n/file.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language } from "../i18n/messages.ts";
import "../layout/grid.ts";
import { choiceStyles } from "./choice-styles.ts";
import { downloadJson } from "./download.ts";
import { type Editor, problemOf } from "./editor.ts";
import {
  fileChanges,
  type Group,
  MAX_FILE,
  missingIds,
  personal,
  type Renamed,
  wrongWith,
} from "./file.ts";
import { isLayer } from "./layers.ts";
import "./still-tile.ts";

const FILE_NAME = "snugboard-settings.json";
/** So many names of one kind show at once; a button shows the rest. */
const SHOWN = 12;
/** The most characters of a place. It is from a file: it can be as long as somebody wants. */
const PLACE_LENGTH = 60;
const shortPlace = (place: string): string =>
  place.length > PLACE_LENGTH ? `${cleanName(place, PLACE_LENGTH) ?? ""}\u2026` : place;
/** So many places in a file that are not right. */
const PLACES = 3;
/** So many rooms show how Home will be. */
const EXAMPLES = 4;

/** What this home does not have, of the file in a draft. The panel can be built again in between. */
const missingOf = new WeakMap<Editor, readonly string[]>();

export class EditFile extends LitElement {
  static override properties = {
    // The same object with something else in it: the shell draws only when it changed.
    editor: { attribute: false, hasChanged: () => true },
    home: { attribute: false },
    language: {},
    words: { attribute: false },
    names: { state: true },
    easier: { state: true },
    made: { state: true },
    busy: { state: true },
    wrong: { state: true },
    all: { state: true },
  };

  declare editor: Editor | null;
  declare home: HomeSnapshot | undefined;
  declare language: Language;
  declare words: FileWords;
  declare private names: boolean;
  declare private easier: boolean;
  /** The text of the file that was made last, and of which layer. */
  declare private made: { readonly text: string; readonly layer: string } | null;
  declare private busy: boolean;
  declare private wrong: string | null;
  /** The kinds of which every name shows. */
  declare private all: ReadonlySet<string>;
  /** Where the focus goes after the next draw. */
  private focusOn: string | null = "#save";

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
    this.names = false;
    this.easier = false;
    this.made = null;
    this.busy = false;
    this.wrong = null;
    this.all = new Set();
  }

  static override styles = [
    ...choiceStyles,
    css`
      :host {
        display: block;
        max-width: calc(var(--sb-height-tile-tablet) * 6);
      }
      section + section {
        margin-top: var(--sb-space-7);
      }
      h2 {
        margin: 0 0 var(--sb-space-2);
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
      }
      h3 {
        margin: var(--sb-space-4) 0 var(--sb-space-1);
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-strong);
      }
      ul {
        margin: 0;
        padding: 0 0 0 var(--sb-space-5);
      }
      li {
        margin: 0 0 var(--sb-space-1);
        font-size: var(--sb-font-size-body);
        overflow-wrap: anywhere;
      }
      .choices {
        margin-bottom: var(--sb-space-4);
      }
      .option {
        margin: 0 0 var(--sb-space-4);
      }
      .option label {
        position: relative;
        display: inline-block;
        margin: 0 0 var(--sb-space-1);
      }
      /* An empty box, so that it does not look like a button. */
      input[type="checkbox"]:not(:checked) + .face::before {
        content: "";
        flex: none;
        width: var(--sb-space-4);
        height: var(--sb-space-4);
        margin-right: var(--sb-space-3);
        border: var(--sb-line-strong) solid var(--sb-text-secondary);
        border-radius: var(--sb-space-1);
      }
      input[type="checkbox"]:checked + .face {
        border-color: var(--sb-accent);
        font-weight: var(--sb-font-weight-strong);
      }
      button {
        cursor: pointer;
      }
      [aria-disabled="true"],
      input:disabled + .face {
        color: var(--sb-text-muted);
        cursor: default;
      }
      .text {
        display: block;
        margin: var(--sb-space-4) 0;
        font-size: var(--sb-font-size-body);
      }
      textarea {
        display: block;
        box-sizing: border-box;
        width: 100%;
        min-height: calc(var(--sb-height-control) * 2);
        margin: var(--sb-space-1) 0 0;
        padding: var(--sb-space-3);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-text-secondary);
        border-radius: var(--sb-radius-control);
        font: inherit;
      }
      .wrong {
        color: var(--sb-text-primary);
        font-weight: var(--sb-font-weight-strong);
      }
      .all {
        margin: var(--sb-space-2) 0;
      }
      .examples {
        margin: var(--sb-space-2) 0 var(--sb-space-5);
      }
    `,
  ];

  private get ready(): boolean {
    return this.editor?.phase === "editing" && !this.busy;
  }

  private get layer(): "house" | "user" {
    return this.editor?.layer === "house" ? "house" : "user";
  }

  private button(name: string, word: string, act: () => void): TemplateResult {
    return html`<button
      type="button"
      class=${name}
      aria-disabled=${this.ready ? nothing : "true"}
      @click=${() => {
        if (this.ready) act();
      }}
    >${word}</button>`;
  }

  /** What went wrong and is not about a file: the words of a save, and nothing was saved here. */
  private failed(error: unknown): string {
    const problem = problemOf(error);
    return editWords(this.language).problems[problem === "unsure" ? "offline" : problem];
  }

  private async save(): Promise<void> {
    const { editor, layer } = this;
    if (editor === null) return;
    this.busy = true;
    this.wrong = null;
    try {
      const answer = await editor.send("export", {
        layer,
        names: this.names,
        accessibility: this.easier,
      });
      if (!isLayer(answer) || !isLayer(answer.file)) throw answer;
      const text = `${JSON.stringify(answer.file, null, 2)}\n`;
      this.made = { text, layer };
      downloadJson(text, FILE_NAME, this.renderRoot);
      editor.say(this.words.save.done);
    } catch (error) {
      this.wrong = this.failed(error);
    }
    this.busy = false;
  }

  private choose(input: HTMLInputElement): void {
    const [file] = Array.from(input.files ?? []);
    // The same file can be chosen again.
    if (file === undefined) return;
    if (file.size > MAX_FILE * 4) {
      input.value = "";
      this.wrong = this.words.wrong.tooLarge;
      return;
    }
    const reader = new FileReader();
    reader.onload = () => void this.look(String(reader.result));
    reader.onerror = () => {
      this.wrong = this.words.wrong.notAFile;
    };
    reader.readAsText(file);
    input.value = "";
  }

  /** Asks what a file would do, and puts that in the draft. */
  private async look(text: string): Promise<void> {
    const { editor, layer, words } = this;
    if (editor === null || !this.ready) return;
    this.wrong = null;
    if (text.length > MAX_FILE) {
      this.wrong = words.wrong.tooLarge;
      return;
    }
    this.busy = true;
    try {
      // Half a character cannot be sent: Home Assistant would end the connection.
      const answer = await editor.send("import", { layer, text: text.replace(/\p{Cs}/gu, "?") });
      if (!isLayer(answer) || !isLayer(answer.settings)) throw answer;
      const { settings, warnings } = answer;
      if (editor.phase !== "editing" || editor.layer !== layer) return;
      missingOf.set(editor, missingIds(settings, warnings));
      this.all = new Set();
      editor.say(null);
      editor.change(() => settings);
      if (editor.dirty) this.focusOn = "#result";
      else editor.say(words.take.nothing);
    } catch (error) {
      const why = wrongWith(error);
      this.wrong = why === null ? this.failed(error) : words.wrong[why.problem];
      if (why?.problem === "settings" && why.places.length > 0)
        this.wrong += ` ${words.places} ${why.places.slice(0, PLACES).map(shortPlace).join(", ")}`;
    } finally {
      this.busy = false;
    }
  }

  private option(name: "names" | "easier", word: string, note: string): TemplateResult {
    return html`<div class="option">
      <label>
        <input
          type="checkbox"
          name=${name}
          .checked=${this[name]}
          ?disabled=${!this.ready}
          aria-describedby=${`${name}-note`}
          @change=${(event: Event) => {
            this[name] = (event.target as HTMLInputElement).checked;
          }}
        >
        <span class="face">${word}</span>
      </label>
      <p id=${`${name}-note`}>${note}</p>
    </div>`;
  }

  private renderSave(editor: Editor): TemplateResult {
    const t = this.words.save;
    const { names, easier } = personal(editor.stored);
    const { setup_done: _done, ...kept } = editor.stored;
    const made = this.made?.layer === this.layer ? this.made : null;
    return html`<section>
      <h2 id="save" tabindex="-1">${t.title}</h2>
      ${
        Object.keys(kept).length === 0
          ? html`<p>${t.empty[this.layer]}</p>`
          : html`<p>${t.text[this.layer]}</p>
            ${names > 0 ? this.option("names", t.names(names), t.namesNote) : nothing}
            ${easier ? this.option("easier", t.easier, t.easierNote) : nothing}
            <p>${t.ids}</p>
            <div class="choices">${this.button("save", t.act, () => void this.save())}</div>
            ${
              made === null
                ? nothing
                : html`<label class="text">${t.same}<textarea
                    class="same"
                    readonly
                    rows="6"
                    spellcheck="false"
                    .value=${made.text}
                    @focus=${(event: Event) => (event.target as HTMLTextAreaElement).select()}
                  ></textarea></label>`
            }`
      }
    </section>`;
  }

  private renderTake(): TemplateResult {
    const t = this.words.take;
    return html`<section>
      <h2>${t.title}</h2>
      <p>${t.text[this.layer]}</p>
      <p>${t.trust}</p>
      <div class="choices"><label>
        <input
          type="file"
          accept=".json,application/json,text/plain"
          ?disabled=${!this.ready}
          @change=${(event: Event) => this.choose(event.target as HTMLInputElement)}
        >
        <span class="face">${t.choose}</span>
      </label></div>
      <label class="text">${t.paste}<textarea
        class="paste"
        rows="3"
        spellcheck="false"
        autocomplete="off"
      ></textarea></label>
      <div class="choices">${this.button("look", t.look, () => {
        const text = this.renderRoot.querySelector<HTMLTextAreaElement>(".paste")?.value ?? "";
        void this.look(text);
      })}</div>
      ${this.busy ? html`<p role="status">${t.reading}</p>` : nothing}
    </section>`;
  }

  /** One kind of change with its names. Long ones start with a part. */
  private kind(
    key: string,
    title: string,
    lines: readonly TemplateResult[],
  ): TemplateResult | typeof nothing {
    if (lines.length === 0) return nothing;
    const every = this.all.has(key) || lines.length <= SHOWN;
    return html`<div data-part=${key}>
      <h3>${title}</h3>
      <ul>${(every ? lines : lines.slice(0, SHOWN)).map((line) => html`<li>${line}</li>`)}</ul>
      ${
        every
          ? nothing
          : html`<button
              type="button"
              class="all"
              @click=${() => {
                this.all = new Set([...Array.from(this.all), key]);
              }}
            >${this.words.result.all(lines.length)}</button>`
      }
    </div>`;
  }

  private renderResult(editor: Editor, model: HomeModel | undefined): TemplateResult {
    const t = this.words.result;
    const { unnamed } = firstMessagesFor(this.language).tile;
    const changes = fileChanges(editor.stored, editor.settings, editor.below);
    // The name in the draft would be the new one: the old one says what it is about.
    const nameOf = (group: Group, id: string): string | undefined =>
      group === "rooms" ? model?.rooms.get(id)?.name : model?.items.get(id)?.name;
    const here = (group: Group) => (id: string) =>
      group === "rooms" ? model?.rooms.has(id) === true : model?.snapshot.entities.has(id) === true;
    const names = (group: Group, ids: readonly string[]) =>
      ids.filter(here(group)).map((id) => renderName(nameOf(group, id), unnamed));
    const renamed = ({ group, id, name }: Renamed): TemplateResult => {
      const was = nameOf(group, id) || unnamed;
      return html`<span dir="auto">${name === null ? t.ownName(was) : t.name(was, name)}</span>`;
    };
    const missing = missingOf.get(editor) ?? [];
    const shown = this.home === undefined ? undefined : editor.preview(this.home);
    const rooms =
      shown === undefined || shown.freshness === "loading"
        ? []
        : modelOf(shown).floors.reduce<string[]>((all, floor) => all.concat(floor.roomIds), []);
    return html`<section>
      <h2 id="result" tabindex="-1">${t.title}</h2>
      <p>${t.text[this.layer]}</p>
      ${changes.look ? html`<h3 data-part="look">${t.look}</h3>` : nothing}
      ${changes.order ? html`<h3 data-part="order">${t.order}</h3>` : nothing}
      ${changes.modules ? html`<h3 data-part="modules">${t.modules}</h3>` : nothing}
      ${(["rooms", "items"] as const).map(
        (
          group,
        ) => html`${this.kind(`hidden-${group}`, t.hidden[group], names(group, changes.hidden[group]))}
          ${this.kind(`shown-${group}`, t.shown[group], names(group, changes.shown[group]))}`,
      )}
      ${this.kind(
        "renamed",
        t.renamed,
        changes.renamed.filter(({ group, id }) => here(group)(id)).map(renamed),
      )}
      ${this.kind("pages", t.pages, names("rooms", changes.pages))}
      ${this.kind(
        "missing",
        t.missing(missing.length),
        missing.map((id) => renderName(id, unnamed)),
      )}
      ${missing.length > 0 ? html`<p>${t.missingNote}</p>` : nothing}
      ${
        rooms.length === 0
          ? nothing
          : html`<h3>${t.example}</h3>
            <snugboard-grid class="examples">${rooms.slice(0, EXAMPLES).map(
              (id) => html`<snugboard-still-tile
                .home=${shown}
                area-id=${id}
                language=${this.language}
              ></snugboard-still-tile>`,
            )}</snugboard-grid>`
      }
      <div class="choices">${this.button("drop", t.drop, () => {
        editor.change(() => editor.stored);
        editor.say(t.dropped);
        this.focusOn = "input[type=file]";
      })}</div>
    </section>`;
  }

  protected override updated(_changed: PropertyValues): void {
    if (this.focusOn === null || !this.ready) return;
    const next = this.renderRoot.querySelector<HTMLElement>(this.focusOn);
    if (next === null) return;
    this.focusOn = null;
    next.focus();
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, home } = this;
    // While it reads there is nothing to show: it would say that nothing was changed yet.
    if (editor === null || editor.phase === "opening") return nothing;
    const model = home === undefined || home.freshness === "loading" ? undefined : modelOf(home);
    return editor.dirty
      ? this.renderResult(editor, model)
      : html`${this.renderSave(editor)}${this.renderTake()}
        <div role="alert">${this.wrong === null ? nothing : html`<p class="wrong">${this.wrong}</p>`}</div>`;
  }
}

if (!customElements.get("snugboard-edit-file"))
  customElements.define("snugboard-edit-file", EditFile);
