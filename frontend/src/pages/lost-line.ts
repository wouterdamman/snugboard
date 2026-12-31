// <snugboard-lost-line>: one calm line on Home when the safety settings were damaged and are gone, because
// lamp buttons do nothing then and somebody must know why. A file of its own that only such a home
// fetches, with its few words in both languages. In the light DOM: it looks like the line above it.
import { html, LitElement, type TemplateResult } from "lit";
import "../app/shared.ts";
import type { Address } from "../app/address.ts";
import type { Language } from "../i18n/messages.ts";
import { firstIcon } from "../icons/first.ts";

const WORDS: Readonly<Record<Language, { readonly text: string; readonly ask: string }>> = {
  en: {
    text: "The safety settings are gone, so everything asks first. Lamps go on and off inside a room.",
    ask: "An administrator can choose the settings again.",
  },
  nl: {
    text: "De veiligheidsinstellingen zijn weg, dus alles wordt eerst gevraagd. Lampen schakel je in de kamer zelf.",
    ask: "Een beheerder kan de instellingen opnieuw kiezen.",
  },
};

export class LostLine extends LitElement {
  static override properties = {
    language: {},
    admin: { type: Boolean },
    go: { attribute: false },
  };

  declare language: Language;
  declare admin: boolean;
  declare go: (address: Address) => void;

  constructor() {
    super();
    this.language = "en";
    this.admin = false;
    this.go = () => undefined;
  }

  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override render(): TemplateResult {
    const { text, ask } = WORDS[this.language];
    return html`<button type="button" class="strip" @click=${() => this.go({ page: "security" })}
      >${firstIcon("attention")}<span class="strip-text"><span>${text}</span>${
        this.admin ? "" : html`<span>${ask}</span>`
      }</span>${firstIcon("forward")}</button>`;
  }
}

if (!customElements.get("snugboard-lost-line"))
  customElements.define("snugboard-lost-line", LostLine);
