// What the pages that are fetched on demand share: what the shell gives them, and cards in a grid.
import { css, LitElement, type PropertyDeclarations, type TemplateResult } from "lit";
import type { DeliberateDialog } from "../cards/base/deliberate-dialog.ts";
import { noticeStyles } from "../cards/base/notice.ts";
import type { Item } from "../data/types.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { cellStyles, renderCells, renderInOrder } from "./cells.ts";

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

  private context() {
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

  /** What needs attention: the worst first, whatever its form. */
  protected inOrder(items: readonly Item[]): TemplateResult {
    return renderInOrder(items, this.context());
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
