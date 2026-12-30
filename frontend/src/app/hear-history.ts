// Opens the history dialog when a card asks for it. Only cards ask, so this comes with them and is
// not in the first load. The dialog is a file of its own, fetched at the first question.
import type { HistoryDialog } from "../cards/history/history-dialog.ts";
import { HISTORY_EVENT, type HistoryDetail, historyDetail } from "../cards/history-event.ts";
import { deepActiveElement } from "../pages/keep-place.ts";
import { loadPart, type PartResult } from "./load-part.ts";

/** What the page does for it. */
export interface HistoryHost {
  /** The file of the dialog is on its way after a tap: the page says so at once. */
  waitingForHistory: boolean;
  /** Whether a file is here. If not, the page says so and offers what can help. */
  arrived(state: PartResult, retry: () => void): boolean;
}

const importHistory = () => import("./history.ts");
const hearing = new WeakSet<HTMLElement>();

/** Once per page, from the first file with cards on. */
export function hearHistory(page: HTMLElement & HistoryHost): void {
  if (hearing.has(page)) return;
  hearing.add(page);
  let here = false;
  async function open(detail: HistoryDetail, from: HTMLElement | null): Promise<void> {
    // The first tap fetches the file of the dialog. On a slow line that takes seconds, and a tap
    // that shows nothing looks broken, so the page shows a busy state in the next frame.
    if (!here) page.waitingForHistory = true;
    // A message about an earlier try goes away.
    page.arrived("ready", () => undefined);
    const state = await loadPart(importHistory, (part) => typeof part.HistoryDialog === "function");
    page.waitingForHistory = false;
    if (!page.arrived(state, () => void open(detail, from))) return;
    here = true;
    page.shadowRoot
      ?.querySelector<HistoryDialog>("snugboard-history-dialog")
      ?.open(detail.entityId, from);
  }
  page.addEventListener(HISTORY_EVENT, (event) => {
    const detail = historyDetail(event);
    if (detail !== null) void open(detail, deepActiveElement());
  });
}
