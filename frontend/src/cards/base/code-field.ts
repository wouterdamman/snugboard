// The code field of the deliberate dialog (contract 1.4 to 1.7, section 4, threat T04). A lock or an
// alarm panel can ask for a code. The code lives in this input and in the one call that carries
// it, and nowhere else: not in a property, a reactive state, an attribute, an event, a message, a
// log, an error or storage. The element has no property that holds it and listens to no `input`
// event; the dialog takes it from the input at the moment of the confirmation (`drain`), and the
// input is empty after that. The dialog also clears it whenever it closes.
//
// The field is masked, `autocomplete="off"`, has a numeric keyboard for the kind `number`, a
// visible label, and takes at most CODE_MAX_LENGTH characters. It may stay empty: Home Assistant
// can hold a default code, and then no `code` is sent. We never look at the format of a lock.
import { css, html, LitElement, type TemplateResult } from "lit";
import { baseStyles, focusStyles } from "../../design/styles.ts";
import { messagesFor } from "../../i18n/index.ts";
import type { CodeKind } from "./deliberate-plan.ts";

/** The longest code that is sent: the rule of `code` in `home/deliberate.ts`. A test keeps them equal. */
export const CODE_MAX_LENGTH = 64;

export class CodeField extends LitElement {
  static override properties = {
    kind: {},
    language: {},
  };

  declare kind: CodeKind;
  declare language: string;

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      :host {
        display: block;
        margin-top: var(--sb-space-4);
      }
      label {
        display: block;
        color: var(--sb-text-primary);
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-strong);
      }
      input {
        box-sizing: border-box;
        width: 100%;
        min-height: var(--sb-height-control);
        margin: var(--sb-space-2) 0 0;
        padding: 0 var(--sb-space-3);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line-strong);
        border-radius: var(--sb-radius-control);
        font: inherit;
        letter-spacing: var(--sb-tracking-label);
      }
      p {
        margin: var(--sb-space-2) 0 0;
        color: var(--sb-text-soft);
        font-size: var(--sb-font-size-meta);
      }
    `,
  ];

  constructor() {
    super();
    this.kind = "text";
    this.language = "en";
  }

  /** The input, so that the dialog can keep the focus inside itself. It holds the code. */
  inputElement(): HTMLInputElement | null {
    return this.renderRoot.querySelector("input");
  }

  /** Gives what was typed, and leaves the field empty. The only way the code leaves the input. */
  drain(): string {
    const input = this.inputElement();
    if (input === null) return "";
    const typed = input.value;
    input.value = "";
    return typed;
  }

  /** Empties the field. */
  clear(): void {
    const input = this.inputElement();
    if (input !== null) input.value = "";
  }

  protected override render(): TemplateResult {
    const t = messagesFor(this.language).cards.common;
    return html`<label for="code">${t.code}</label>
      <input
        id="code"
        type="password"
        autocomplete="off"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        inputmode=${this.kind === "number" ? "numeric" : "text"}
        maxlength=${CODE_MAX_LENGTH}
        aria-describedby="code-note"
      />
      <p id="code-note">${t.codeNote}</p>`;
  }
}

if (!customElements.get("snugboard-code-field")) {
  customElements.define("snugboard-code-field", CodeField);
}
