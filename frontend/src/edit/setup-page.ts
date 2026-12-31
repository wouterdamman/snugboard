// <snugboard-edit-setup>: the questions of the setup about the person and about the house (contract 2.2).
// The last question, what opens a door, is the page of the safety settings. A question is a part of the
// gear menu with other words, so it stores the same and shows it at once on the whole page. Names of
// rooms are hostile input and go in as text.
import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import "../app/shared.ts";
import { modelOf } from "../data/cache.ts";
import { type EditWords, editWords } from "../i18n/edit.ts";
import { firstMessagesFor, LANGUAGES } from "../i18n/first.ts";
import type { SetupWords } from "../i18n/setup.ts";
import { type Editor, type Question, SETUP_DONE } from "./editor.ts";
import { put, withRoomHidden } from "./layers.ts";
import { EditLook } from "./look.ts";
import { focusStep, renderStep, stepStyles } from "./step.ts";

export class EditSetup extends EditLook {
  static override properties = { ...EditLook.properties, words: { attribute: false } };

  declare words: SetupWords;

  static override styles = [
    ...EditLook.styles,
    stepStyles,
    css`
      :host {
        display: block;
      }
      /* A question with a few large answers. More languages go to a next line. */
      .language {
        margin-top: var(--sb-space-3);
      }
      .language label {
        flex: 1 1 calc(var(--sb-height-tile-tablet) * 2);
      }
      .language .face {
        min-height: calc(var(--sb-height-control) * 2);
        padding: var(--sb-space-3) var(--sb-space-5);
        font-size: var(--sb-font-size-page-title);
      }
    `,
  ];

  /** Every room, with a check box: on the dashboard or not. */
  private rooms(): TemplateResult | typeof nothing {
    const { editor, home } = this;
    if (editor === null || home === undefined || home.freshness === "loading") return nothing;
    const model = modelOf(home);
    const ids = model.floors.reduce<string[]>((all, floor) => all.concat(floor.roomIds), []);
    if (ids.length === 0) return nothing;
    const { unnamed } = firstMessagesFor(this.language).tile;
    return html`<fieldset ?disabled=${!this.ready}>
      <legend>${this.words.rooms}</legend>
      <p>${this.words.roomsNote}</p>
      <div class="choices">${ids.map(
        (id) => html`<label>
          <input
            type="checkbox"
            name="room"
            .checked=${!editor.isHidden(id)}
            @change=${(event: Event) => {
              const hidden = !(event.target as HTMLInputElement).checked;
              editor.change((settings, below) => withRoomHidden(settings, below, id, hidden));
            }}
          >
          <span class="face" dir="auto">${model.rooms.get(id)?.name || unnamed}</span>
        </label>`,
      )}</div>
    </fieldset>`;
  }

  /** Each language in its own words, for whoever cannot read the one that is on the screen. */
  private ownLanguage(t: EditWords["look"]): TemplateResult {
    return html`<div class="choices language" role="radiogroup" aria-labelledby="step">${LANGUAGES.map(
      (name) => html`<label lang=${name}>
        <input
          type="radio"
          name="language"
          ?disabled=${!this.ready}
          .checked=${name === this.language}
          @change=${() => this.editor?.change((settings) => put(settings, "language", name))}
        >
        <span class="face">${t.languages[name]}</span>
      </label>`,
    )}</div>`;
  }

  private houseLanguage(t: EditWords["look"]): TemplateResult {
    return this.radios(
      "language",
      this.words.houseLanguage,
      [
        ["home_assistant", this.words.ownProfile],
        ...LANGUAGES.map((name) => [name, t.languages[name]] as const),
      ],
      String(this.value("language") ?? "home_assistant"),
      (value) => this.set("language", value, "home_assistant"),
    );
  }

  private question(t: EditWords["look"], question: Question): TemplateResult {
    if (question === "language") return this.ownLanguage(t);
    return question === "house"
      ? html`${this.houseLanguage(t)}${this.themes(t)}${this.rooms()}`
      : html`${this.size(t)}${this.easier(t)}`;
  }

  /**
   * The language that a question has beforehand, in the draft, so that Next keeps what the screen says:
   * the one that this person sees now, and for the house the one that they chose. Not when the setup was
   * done before: then the absence of a language is a choice.
   */
  private fill(editor: Editor): void {
    const { question } = editor;
    if (editor.filled === question) return;
    editor.filled = question;
    const language = question === "language" ? this.language : editor.own.language;
    if (
      question !== "easy" &&
      editor.stored[SETUP_DONE] !== true &&
      LANGUAGES.every((name) => name !== editor.settings.language) &&
      LANGUAGES.some((name) => name === language)
    )
      editor.change((settings) => put(settings, "language", language));
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (!this.ready || this.editor?.question == null) return;
    focusStep(this, this.editor.question);
    this.fill(this.editor);
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, language } = this;
    // While it reads there is nothing to show: a choice that nobody made would look like one.
    const question = editor?.question;
    if (editor === null || editor.phase === "opening" || !question || question === "safety")
      return nothing;
    const { title, text } = this.words[question];
    return html`${renderStep(editor, language, title)}
      <p>${text}</p>
      ${this.question(editWords(language).look, question)}`;
  }
}

if (!customElements.get("snugboard-edit-setup"))
  customElements.define("snugboard-edit-setup", EditSetup);
