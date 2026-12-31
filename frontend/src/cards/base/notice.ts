// The five shared states of a card (contract 1.3, section 6): loading, no connection, old data,
// silent and empty. Each has a word and an icon, so colour is never the only carrier. A silent
// item is never "fine" (threat T15): it is never drawn as off, closed, locked, clear or ok.
import { css, html, type TemplateResult } from "lit";
import type { Item } from "../../data/types.ts";
import type { HomeSnapshot } from "../../home/types.ts";
import { firstMessagesFor } from "../../i18n/first.ts";
import type { NoticeName } from "../../i18n/messages.ts";
import { type FirstIconName, firstIcon, iconStyles } from "../../icons/first.ts";

export type Notice = NoticeName;

/** What is said about a whole page or card. A card says itself that its thing is silent, with an icon of its own. */
export type PageNotice = Exclude<Notice, "silent">;

export const NOTICES: readonly PageNotice[] = ["loading", "offline", "stale", "empty"];

/** One icon each, and no two alike. */
export const NOTICE_ICONS: Readonly<Record<PageNotice, FirstIconName>> = {
  loading: "loading",
  offline: "unavailable",
  stale: "stale",
  empty: "home",
};

export interface NoticeInput {
  readonly home: HomeSnapshot | null | undefined;
  /** The item of the card. Absent for a card of a whole room. */
  readonly item?: Pick<Item, "report"> | null;
  /** The card has nothing to show. */
  readonly empty?: boolean;
}

/**
 * The first notice that applies, or null when the card may show its content as live:
 * no data yet is `loading`; no connection is `offline`; data that is not current (a lost
 * connection, or a reconnect that has not delivered new data) is `stale`; an item that Home
 * Assistant does not report on is `silent`; nothing to show is `empty`.
 */
export function noticeOf(input: NoticeInput): Notice | null {
  const { home, item, empty } = input;
  if (!home || home.freshness === "loading") return "loading";
  if (home.connection === "offline") return "offline";
  if (home.freshness === "stale" || home.connection !== "connected") return "stale";
  if (item && item.report !== "live") return "silent";
  if (empty) return "empty";
  return null;
}

/** The icon and the word of a notice, in an element of its own. */
export function renderNotice(notice: PageNotice, language: string): TemplateResult {
  const word = firstMessagesFor(language).notice[notice];
  return html`<span class="sb-notice" data-notice=${notice}>${firstIcon(NOTICE_ICONS[notice])}${word}</span>`;
}

export const noticeStyles = [
  iconStyles,
  css`
    .sb-notice {
      display: inline-block;
      max-width: 100%;
      color: var(--sb-text-secondary);
      font-size: var(--sb-font-size-meta);
      font-weight: var(--sb-font-weight-strong);
      overflow-wrap: break-word;
    }
    .sb-notice .sb-icon {
      --sb-icon-size: var(--sb-icon-size-small);
      display: inline-block;
      vertical-align: middle;
      margin-right: var(--sb-space-1);
    }
    .sb-notice[data-notice="offline"] {
      border-bottom: var(--sb-line-hairline) dashed var(--sb-text-secondary);
    }
  `,
];
