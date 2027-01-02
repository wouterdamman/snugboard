// What the pages that are fetched on demand share: what the shell gives them, and cards in a grid.
import { css, html, LitElement, type PropertyDeclarations, type TemplateResult } from "lit";
import type { DeliberateDialog } from "../cards/base/deliberate-dialog.ts";
import { noticeStyles, renderNotice } from "../cards/base/notice.ts";
import { modelOf } from "../data/cache.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { messagesFor } from "../i18n/index.ts";
import type { PageWords } from "../i18n/messages-pages.ts";
import { cellStyles, renderCells } from "./cells.ts";

export abstract class PageBase extends LitElement {
  static override properties: PropertyDeclarations = {
    home: { attribute: false },
    source: { attribute: false },
    dialog: { attribute: false },
    language: {},
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare dialog: Pick<DeliberateDialog, "open"> | null;
  declare language: string;

  constructor() {
    super();
    this.dialog = null;
    this.language = "en";
  }

  // floor-ok: serverNow is our own HomeSource method, not the browser one
  private readonly now = () => this.source?.serverNow() ?? null;

  protected context() {
    return {
      home: this.home,
      source: this.source,
      dialog: this.dialog,
      language: this.language,
      now: this.now,
    };
  }

  protected cells(items: readonly Item[]): TemplateResult {
    return renderCells(items, this.context());
  }

  /** The page itself, once the home is here. */
  protected abstract fill(model: HomeModel, t: PageWords): TemplateResult;

  protected override render(): TemplateResult {
    const { home, language } = this;
    return home === undefined || home.freshness === "loading"
      ? html`<p>${renderNotice("loading", language)}</p>`
      : this.fill(modelOf(home), messagesFor(language).pages.rooms);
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
      h2 {
        margin: var(--sb-space-6) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
        color: var(--sb-text-secondary);
        overflow-wrap: anywhere;
      }
      section:first-of-type h2 {
        margin-top: var(--sb-space-2);
      }
      h3 {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        margin: var(--sb-space-4) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
        overflow-wrap: anywhere;
      }
      .count {
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        font-weight: var(--sb-font-weight-regular);
      }
      p {
        margin: var(--sb-space-2) 0;
        font-size: var(--sb-font-size-body);
      }
    `,
  ];
}
