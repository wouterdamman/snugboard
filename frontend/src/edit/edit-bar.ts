// <snugboard-edit-bar>: takes the place of the navigation while somebody changes the dashboard. It
// says for whom the change is and what went wrong, and has the two ways out: Cancel and Done.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { editWords } from "../i18n/edit.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Editor } from "./editor.ts";

export class EditBar extends LitElement {
  static override properties = {
    // The same object with something else in it: the shell draws only when it changed.
    editor: { attribute: false, hasChanged: () => true },
    language: {},
  };

  declare editor: Editor | null;
  declare language: string;

  /** A test replaces it. */
  reload: () => void = () => location.reload();

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
  }

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      :host {
        display: block;
        padding: var(--sb-space-3) var(--sb-space-4);
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        margin: calc(var(--sb-space-2) * -1) 0 0;
      }
      .status {
        flex: 1 1 calc(var(--sb-height-tile-tablet) * 2);
        min-width: 0;
        margin: var(--sb-space-2) var(--sb-space-3) 0 0;
        font-size: var(--sb-font-size-body);
        overflow-wrap: anywhere;
      }
      .status p {
        margin: 0;
      }
      .problem {
        font-weight: var(--sb-font-weight-strong);
      }
      button {
        min-height: var(--sb-height-control);
        margin: var(--sb-space-2) 0 0 var(--sb-space-2);
        padding: 0 var(--sb-space-6);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-size: var(--sb-font-size-body);
        cursor: pointer;
      }
      .main:not([aria-disabled]) {
        background: var(--sb-accent);
        color: var(--sb-on-accent);
        border-color: var(--sb-accent);
        font-weight: var(--sb-font-weight-strong);
      }
      [aria-disabled] {
        color: var(--sb-text-secondary);
        cursor: default;
      }
    `,
  ];

  /** The button on the right: what helps now. */
  private main(editor: Editor): TemplateResult {
    const t = editWords(this.language);
    const load = firstMessagesFor(this.language).load;
    const button = (word: string, act: (() => void) | null) => html`<button
      type="button"
      class="main"
      aria-disabled=${act === null ? "true" : nothing}
      @click=${act}
    >${word}</button>`;
    if (editor.problem === "outdated") return button(load.reload, () => this.reload());
    if (editor.phase === "saving") return button(t.saving, null);
    if (editor.phase === "opening")
      return editor.problem === null
        ? button(t.done, null)
        : button(load.retry, () => void editor.open());
    return button(t.done, () => void editor.done());
  }

  protected override render(): TemplateResult | typeof nothing {
    const editor = this.editor;
    if (editor === null) return nothing;
    const t = editWords(this.language);
    const { phase, problem } = editor;
    const reading = phase === "opening" && problem === null;
    return html`<div class="row" role="region" aria-label=${t.bar}>
      <div class="status" role="status">
        <p>${reading ? t.opening : t.layer[editor.layer]}</p>
        ${problem === null ? nothing : html`<p class="problem">${t.problems[problem]}</p>`}
      </div>
      <button
        type="button"
        class="cancel"
        aria-disabled=${phase === "saving" ? "true" : nothing}
        @click=${() => editor.cancel()}
      >${t.cancel}</button>
      ${this.main(editor)}
    </div>`;
  }
}

if (!customElements.get("snugboard-edit-bar")) {
  customElements.define("snugboard-edit-bar", EditBar);
}
