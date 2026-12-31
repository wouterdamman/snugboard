// <snugboard-invite>: asks a new home, and a person who is new, for a few short questions (contract 2.2).
// A file of its own that only they fetch. It says no for good as easily as yes: the questions stay behind
// the gear. Its words are in here in both languages, because they are few and nobody else needs them.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import "./shared.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { SettingsRoute, SetupOpen } from "../home/types.ts";
import { INVITE_WORDS } from "../i18n/invite.ts";
import type { Language } from "../i18n/messages.ts";
import { notNow } from "./not-now.ts";

export class Invite extends LitElement {
  static override properties = {
    language: {},
    layer: {},
    route: { attribute: false },
    start: { attribute: false },
    state: { state: true },
  };

  declare language: Language;
  /** What the questions are about: the person, the house, or both. */
  declare layer: SetupOpen;
  declare route: SettingsRoute | undefined;
  declare start: () => Promise<void>;
  declare private state: "asks" | "busy" | "failed";

  constructor() {
    super();
    this.language = "en";
    this.layer = "user";
    this.start = async () => undefined;
    this.state = "asks";
  }

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      :host {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        padding: var(--sb-space-1) var(--sb-space-4) var(--sb-space-3);
        border-bottom: var(--sb-line-hairline) solid var(--sb-line);
      }
      .text {
        flex: 1 1 calc(var(--sb-height-tile-tablet) * 3);
        min-width: 0;
        margin: var(--sb-space-2) var(--sb-space-3) 0 0;
        font-size: var(--sb-font-size-body);
        overflow-wrap: anywhere;
      }
      p {
        margin: 0;
      }
      .title {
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
      [aria-disabled] {
        color: var(--sb-text-secondary);
        cursor: default;
      }
    `,
  ];

  /** Kept for the layers that were asked about. Then the settings say it, and this element goes. */
  private async later(): Promise<void> {
    if (this.state === "busy") return;
    this.state = "busy";
    const { activeElement } = this.shadowRoot as ShadowRoot;
    const kept = await notNow(this.route, this.layer);
    this.state = kept ? "asks" : "failed";
    // The button goes away: the title of the page is the place to go on.
    const title = (this.getRootNode() as ShadowRoot).querySelector<HTMLElement>(".page-title");
    if (kept && activeElement !== null) title?.focus({ preventScroll: true });
  }

  protected override render(): TemplateResult {
    const t = INVITE_WORDS[this.language];
    const { state } = this;
    return html`<div class="text">
        <p class="title">${t.title}</p>
        <p>${t.text[this.layer]}</p>
        <p role="status">${state === "failed" ? t.failed : ""}</p>
      </div>
      <button
        type="button"
        class="later"
        aria-disabled=${state === "busy" ? "true" : nothing}
        @click=${() => void this.later()}
      >${t.later}</button>
      <button
        type="button"
        class="start"
        aria-disabled=${state === "busy" ? "true" : nothing}
        @click=${() => {
          if (state !== "busy") void this.start();
        }}
      >${t.start}</button>`;
  }
}

if (!customElements.get("snugboard-invite")) customElements.define("snugboard-invite", Invite);
