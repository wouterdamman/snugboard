// <snugboard-home-line>: the lines of Home that few homes have: one when the safety settings were damaged and are
// gone, because lamp buttons do nothing then and somebody must know why; one when there are no rooms to
// show; and one to Lamps when that page has no place in the bar (decision 0059). A file of its own that only such
// a home fetches, with its few words in both languages. The first two are in the light DOM: they look like the lines around them.
import { css, html, LitElement, type TemplateResult } from "lit";
import "../app/shared.ts";
import { modelOf } from "../data/cache.ts";
import { countedLights } from "../data/groups.ts";
import { meaning } from "../data/meaning.ts";
import { signStyles } from "../design/row-styles.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language } from "../i18n/messages.ts";
import { firstIcon, iconStyles } from "../icons/first.ts";
import { shownItems } from "../modules/shown.ts";
import type { HomePageInput } from "./home-page.ts";

interface Words {
  readonly lost: string;
  readonly ask: string;
  readonly hidden: string;
  readonly none: readonly [string, string];
}
const WORDS: Readonly<Record<Language, Words>> = {
  en: {
    lost: "The safety settings are gone, so everything asks first. Lamps go on and off inside a room.",
    ask: "An administrator can choose the settings again.",
    hidden: "Every room is hidden.",
    none: [
      "There are no rooms yet.",
      "Make them in Home Assistant, under Settings, Areas. They appear here by themselves.",
    ],
  },
  nl: {
    lost: "De veiligheidsinstellingen zijn weg, dus alles wordt eerst gevraagd. Lampen schakel je in de kamer zelf.",
    ask: "Een beheerder kan de instellingen opnieuw kiezen.",
    hidden: "Alle kamers zijn verborgen.",
    none: [
      "Er zijn nog geen kamers.",
      "Maak ze in Home Assistant, bij Instellingen, Ruimtes. Ze verschijnen hier vanzelf.",
    ],
  },
};

export class HomeLine extends LitElement {
  static override properties = {
    kind: {},
    input: { attribute: false },
  };

  declare kind: "lost" | "rooms" | "lamps";
  declare input: HomePageInput | undefined;

  /** The row to Lamps, in the form of every other row. The lines that stay in the page do not see this. */
  static override styles = [
    baseStyles,
    iconStyles,
    focusStyles,
    signStyles,
    css`
      .row {
        display: flex;
        align-items: center;
        box-sizing: border-box;
        width: 100%;
        /* With its margin as high as the place that Home keeps for it. */
        min-height: calc(var(--sb-space-5) * 3);
        margin: var(--sb-space-4) 0 0;
        padding: var(--sb-space-2) var(--sb-space-3);
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
        color: var(--sb-text-primary);
        font: inherit;
        font-size: var(--sb-font-size-body);
        text-align: start;
        cursor: pointer;
      }
      .name {
        flex: 1 1 0;
        min-width: 0;
        font-weight: var(--sb-font-weight-strong);
      }
      .says,
      .row > :last-child {
        margin-left: var(--sb-space-2);
        color: var(--sb-text-secondary);
      }
    `,
  ];

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    return this.kind === "lamps" ? super.createRenderRoot() : this;
  }

  protected override render(): TemplateResult {
    const { home, language, go } = this.input as HomePageInput;
    const words = WORDS[language];
    if (this.kind === "lost")
      return html`<button type="button" class="strip" @click=${() => go({ page: "security" })}
      >${firstIcon("attention")}<span class="strip-text"><span>${words.lost}</span>${
        home?.settings?.admin ? "" : html`<span>${words.ask}</span>`
      }</span>${firstIcon("forward")}</button>`;
    const model = modelOf(home as HomeSnapshot);
    if (this.kind === "rooms")
      return html`${(model.rooms.size ? [words.hidden] : words.none).map(
        (text) => html`<p class="no-rooms">${text}</p>`,
      )}`;
    const { shell, tile: says } = firstMessagesFor(language);
    const on = countedLights(shownItems(model), model).filter(
      (item) => meaning(item) === "on",
    ).length;
    return html`<button type="button" class="row" @click=${() => go({ page: "lamps" })}
      ><span class="sign" data-tone=${on ? "active" : "idle"}>${firstIcon(on ? "light-on" : "light")}</span><span class="name">${shell.lamps}</span
      > <span class="says">${on ? says.on(on) : says.off}</span>${firstIcon("forward")}</button>`;
  }
}

if (!customElements.get("snugboard-home-line"))
  customElements.define("snugboard-home-line", HomeLine);
