// The pages of a room, the lamps and the climate, with the cards that nearly every page shows. One entry, so the page has
// them all or none. The other cards are in the parts of cards/card-parts.ts, and the confirmation
// dialog comes right after them (`Shell.dialog`).
import { html, type TemplateResult } from "lit";
import type { DeliberateDialog } from "../cards/base/deliberate-dialog.ts";
import { renderNotice } from "../cards/base/notice.ts";
import { partState } from "../cards/card-parts.ts";
import type { EditView } from "../edit/editor.ts";
import type { HomeSnapshot, HomeSource, SettingsPart } from "../home/types.ts";
import type { Language } from "../i18n/messages.ts";
import type { ScreenType } from "../layout/screen.ts";
import "../pages/kind-page.ts";
import "../pages/room-page.ts";
import type { Address } from "./address.ts";
import type { RestPage } from "./at-rest.ts";
import { type HistoryHost, hearHistory as hear } from "./hear-history.ts";
import { hearRest } from "./hear-rest.ts";
import "./shared.ts";

/** What the page does for these files, once they are here: the history pop-up, and a tablet on the wall goes to rest. */
export function hearHistory(page: HistoryHost & RestPage): void {
  hear(page);
  hearRest(page);
}

/** Says that this is our file, and that it arrived whole (contract 1.9, section 7). */
export const REST = true;

/** What the shell gives to a page. */
export interface PageInput {
  readonly address: Address;
  readonly home: HomeSnapshot | undefined;
  readonly source: HomeSource | undefined;
  readonly dialog: Pick<DeliberateDialog, "open">;
  readonly screen: ScreenType;
  readonly language: Language;
  /** Starts to change something. Null: there is nothing to change, or no way to save it. */
  readonly edit: ((layer: SettingsPart, view: EditView) => void) | null;
}

/** Every page but the home. Here and not in the shell: the first load does not need it. */
export function renderRest(input: PageInput): TemplateResult {
  const { address, home, source, dialog, screen, language, edit } = input;
  switch (address.page) {
    case "energy":
    case "media":
    case "security": {
      // Its file is one of the parts. Without it the message of the parts stands above this.
      const file = partState(address.page === "media" ? "speakers" : address.page);
      if (file === "failed" || file === "broken") return html``;
      if (file !== "ready") return html`<p>${renderNotice("loading", language)}</p>`;
      if (address.page === "media")
        return html`<snugboard-media-page .input=${input}></snugboard-media-page>`;
      if (address.page === "energy")
        return html`<snugboard-energy-page .input=${input}></snugboard-energy-page>`;
      // The class is the name of the view that its button opens: the shell gives it the focus back.
      return html`<snugboard-security-page
        class="safety"
        .home=${home}
        .source=${source}
        .dialog=${dialog}
        .screen=${screen}
        .edit=${edit !== null && home?.settings?.admin ? () => edit("safety", "safety") : null}
        language=${language}
      ></snugboard-security-page>`;
    }
    case "lamps":
    case "climate":
      return html`<snugboard-kind-page
        page=${address.page}
        .home=${home}
        .source=${source}
        .dialog=${dialog}
        language=${language}
      ></snugboard-kind-page>`;
    case "remote":
      return html`<snugboard-remote-page .input=${input}></snugboard-remote-page>`;
    default:
      return html`<snugboard-room-page
        .areaId=${address.page === "room" ? address.id : null}
        .home=${home}
        .source=${source}
        .dialog=${dialog}
        language=${language}
      ></snugboard-room-page>`;
  }
}
