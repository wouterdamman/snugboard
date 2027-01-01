// <snugboard-controls>: the controls that somebody put on Home (contract 3.3a), the last part of the block
// above the rooms. The same lines as on the page of a room, in one card. The one part of the block that
// operates something: it has the dialog of the page, and every press goes through the card.
import { css, html, LitElement, type PropertyValues, type TemplateResult } from "lit";
import type { DeliberateDialog } from "../cards/base/deliberate-dialog.ts";
import { noticeStyles } from "../cards/base/notice.ts";
import { neededCardParts, onCardParts, retryCardParts } from "../cards/card-parts.ts";
import { renderLoadFailure } from "../cards/load-failure.ts";
import { modelOf } from "../data/cache.ts";
import type { Item } from "../data/types.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { languageOf } from "../i18n/first.ts";
import { messagesFor } from "../i18n/index.ts";
import { loadWords } from "../i18n/words.ts";
import { cellStyles, renderCells } from "../pages/cells.ts";

/** What was chosen and can be operated now. What is hidden is hidden here too. */
export function controlsOf(home: HomeSnapshot, ids: readonly string[]): readonly Item[] {
  const { items } = modelOf(home);
  return Array.from(new Set(ids))
    .map((id) => items.get(id))
    .filter(
      (item): item is Item =>
        item?.kind === "control" && home.settings?.hiddenItems.has(item.id) !== true,
    );
}

// Not a PageBase: then that would be a file of its own, and every page would pay for it.
export class Controls extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    dialog: { attribute: false },
    language: {},
    items: { attribute: false },
    wordless: { state: true },
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare dialog: Pick<DeliberateDialog, "open"> | null;
  declare language: string;

  declare items: readonly Item[];
  /** The file with the words did not come. On Home nothing else asks for it this early. */
  declare private wordless: boolean;
  private stop: (() => void) | undefined;

  constructor() {
    super();
    this.dialog = null;
    this.language = "en";
    this.items = [];
    this.wordless = false;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    noticeStyles,
    cellStyles,
    css`
      :host {
        display: block;
      }
      /* The block says with --columns how many fit. Every line has its hairline above it. */
      .list {
        display: grid;
        grid-template-columns: repeat(var(--columns, 1), minmax(0, 1fr));
        padding: 0;
        overflow: hidden;
      }
      .list > *,
      .list > * + * {
        margin-top: calc(var(--sb-line-hairline) * -1);
      }
      /* The last one that is alone on its line has the whole line: no hole, and no line that stops. */
      .list > :last-child:nth-child(odd) {
        grid-column: 1 / -1;
      }
      .list > *::before {
        content: "";
        margin: 0 var(--sb-space-4);
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    this.stop = onCardParts(() => this.requestUpdate());
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stop?.();
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("language")) this.words();
  }

  private words(): void {
    this.wordless = false;
    void loadWords("pages", languageOf(this.language), () => this.words()).then((result) => {
      this.wordless = result !== "ready";
      this.requestUpdate();
    });
  }

  // floor-ok: serverNow is our own HomeSource method, not the browser one
  private readonly now = () => this.source?.serverNow() ?? null;

  protected override render(): TemplateResult {
    const parts = neededCardParts();
    if (this.wordless || parts === "failed" || parts === "broken")
      return renderLoadFailure(
        languageOf(this.language),
        parts === "broken"
          ? null
          : () => {
              if (this.wordless) this.words();
              retryCardParts();
            },
      );
    // No word is here yet: the lines are as high as they will be.
    if (messagesFor(this.language) === undefined)
      return html`<div class="list" aria-busy="true">${this.items.map(
        () => html`<snugboard-lazy-cell size="tool"></snugboard-lazy-cell>`,
      )}</div>`;
    const { home, source, dialog, language } = this;
    return renderCells(this.items, { home, source, dialog, language, now: this.now });
  }
}

if (!customElements.get("snugboard-controls"))
  customElements.define("snugboard-controls", Controls);
