// <snugboard-invite>: asks a new home, and a person who is new, for a few short questions (contract 2.2).
// A file of its own that only they fetch. It says no for good as easily as yes: the questions stay behind
// the gear. Its words are in here in both languages, because they are few and nobody else needs them.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import "./shared.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { SettingsRoute, SetupOpen } from "../home/types.ts";
import { INVITE_WORDS } from "../i18n/invite.ts";
import type { Language } from "../i18n/messages.ts";
import { MOVED_MS } from "../pages/keep-place.ts";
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
      /* The page keeps its place from the first drawing, so many high (pages/home-page.ts). */
      :host {
        display: block;
        padding-top: var(--sb-space-2);
      }
      .card {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        min-height: calc(var(--sb-height-tile-tablet) - var(--sb-space-2));
        /* Low enough for three lines of text in the place that the page keeps. */
        padding: var(--sb-space-3) var(--sb-space-5);
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      /* Next to the buttons where there is room, else above them. */
      .text {
        flex: 99 1 calc(var(--sb-height-tile-tablet) * 3);
        min-width: 0;
        margin: 0 var(--sb-space-5) 0 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-body);
        overflow-wrap: anywhere;
      }
      p {
        margin: 0;
      }
      .title {
        margin: 0 0 var(--sb-space-1);
        color: var(--sb-text-primary);
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
      }
      .ways {
        /* Under the text they share the whole width. */
        flex: 1 1 auto;
        display: flex;
        flex-wrap: wrap;
        /* As much under the buttons as they have above them, so they stand in the middle. */
        margin: 0 0 var(--sb-space-2) calc(var(--sb-space-3) * -1);
      }
      button {
        flex: 1 1 auto;
        min-height: var(--sb-height-control);
        margin: var(--sb-space-2) 0 0 var(--sb-space-3);
        padding: 0 var(--sb-space-6);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-size: var(--sb-font-size-body);
        cursor: pointer;
      }
      .start:not([aria-disabled]) {
        background: var(--sb-accent);
        color: var(--sb-on-accent);
        border-color: var(--sb-accent);
        font-weight: var(--sb-font-weight-strong);
      }
      [aria-disabled] {
        background: var(--sb-surface-control);
        color: var(--sb-text-secondary);
        cursor: default;
      }
    `,
  ];

  /** The rooms move down when it comes and up when it goes: a press that was for one must not hit another. */
  private hold(): void {
    const { host } = this.getRootNode() as ShadowRoot;
    const { style } = host as HTMLElement;
    const press = (events: string) => {
      style.pointerEvents = events;
      style.setProperty("--press", events);
    };
    press("none");
    setTimeout(() => press(""), MOVED_MS);
  }

  protected override firstUpdated(): void {
    this.hold();
  }

  /** Kept for the layers that were asked about. Then the settings say it, and this element goes. */
  private async later(): Promise<void> {
    if (this.state === "busy") return;
    this.state = "busy";
    const { activeElement } = this.shadowRoot as ShadowRoot;
    const kept = await notNow(this.route, this.layer);
    this.state = kept ? "asks" : "failed";
    if (kept) this.hold();
    // The button goes away: the title of the page is the place to go on.
    const title = (this.getRootNode() as ShadowRoot).querySelector<HTMLElement>(".page-title");
    if (kept && activeElement !== null) title?.focus({ preventScroll: true });
  }

  protected override render(): TemplateResult {
    const t = INVITE_WORDS[this.language];
    const { state } = this;
    return html`<div class="card"><div class="text">
        <p class="title">${t.title}</p>
        <p>${t.text[this.layer]}</p>
        <p role="status">${state === "failed" ? t.failed : ""}</p>
      </div>
      <div class="ways"><button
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
      >${t.start}</button></div></div>`;
  }
}

if (!customElements.get("snugboard-invite")) customElements.define("snugboard-invite", Invite);
