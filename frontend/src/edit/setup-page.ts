// <snugboard-edit-setup>: the questions of the setup about the house and about the person (contract 2.2).
// The first question, what opens a door, is the page of the safety settings. A question is a part of the
// gear menu with other words, so it stores the same and shows it at once on the whole page. Names of
// rooms are hostile input and go in as text.
import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import "../app/shared.ts";
import { modelOf } from "../data/cache.ts";
import { type EditWords, editWords } from "../i18n/edit.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { SetupWords } from "../i18n/setup.ts";
import { withRoomHidden } from "./layers.ts";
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

  private question(t: EditWords["look"]): TemplateResult {
    return this.editor?.layer === "house"
      ? html`${this.languages(t)}${this.themes(t)}${this.rooms()}`
      : html`${this.size(t)}${this.easier(t)}`;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.ready && this.editor !== null) focusStep(this, this.editor.layer);
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, language } = this;
    // While it reads there is nothing to show: a choice that nobody made would look like one.
    if (editor === null || editor.phase === "opening" || editor.layer === "safety") return nothing;
    const { title, text } = this.words[editor.layer];
    return html`${renderStep(editor, language, title)}
      <p>${text}</p>
      ${this.question(editWords(language).look)}`;
  }
}

if (!customElements.get("snugboard-edit-setup"))
  customElements.define("snugboard-edit-setup", EditSetup);
