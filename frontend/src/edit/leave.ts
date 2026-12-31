// <snugboard-edit-leave>: somebody goes back and something is not kept yet (decision 0043). Three answers,
// and nothing happens before one of them. The screen itself waits under it.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { editWords } from "../i18n/edit.ts";
import type { Editor } from "./editor.ts";
import { stepStyles } from "./step.ts";

export class EditLeave extends LitElement {
  static override properties = { editor: { attribute: false }, language: {} };

  declare editor: Editor | null;
  declare language: string;

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
  }

  static override styles = [
    baseStyles,
    focusStyles,
    stepStyles,
    css`
      p {
        margin: 0;
        font-size: var(--sb-font-size-body);
      }
      button {
        min-height: var(--sb-height-control);
        margin: var(--sb-space-4) var(--sb-space-2) 0 0;
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-size: var(--sb-font-size-body);
        cursor: pointer;
      }
      .keep {
        background: var(--sb-accent);
        color: var(--sb-on-accent);
        border-color: var(--sb-accent);
        font-weight: var(--sb-font-weight-strong);
      }
    `,
  ];

  protected override firstUpdated(): void {
    this.renderRoot.querySelector<HTMLElement>("#step")?.focus();
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor } = this;
    if (editor === null) return nothing;
    const t = editWords(this.language).leave;
    return html`<section
      aria-labelledby="step"
      @keydown=${(event: KeyboardEvent) => {
        if (event.key === "Escape") editor.stay();
      }}
    >
      <h2 id="step" tabindex="-1">${t.title}</h2>
      <p>${t.text}</p>
      <div>
        <button type="button" class="keep" @click=${() => void editor.keep()}>${t.keep}</button>
        <button type="button" @click=${() => editor.discard()}>${t.discard}</button>
        <button type="button" @click=${() => editor.stay()}>${t.stay}</button>
      </div>
    </section>`;
  }
}

if (!customElements.get("snugboard-edit-leave"))
  customElements.define("snugboard-edit-leave", EditLeave);
