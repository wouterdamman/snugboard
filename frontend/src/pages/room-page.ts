// <snugboard-room-page>: everything of one room, the important things first (contract 1.9, section 5).
// With `areaId` null it shows the things that are in no room.
import { css, html, type TemplateResult } from "lit";
import { renderNotice } from "../cards/base/notice.ts";
import { modelOf } from "../data/cache.ts";
import { SteadyGroups } from "../data/order.ts";
import { pageWords } from "../i18n/pages.ts";
import { form } from "./form.ts";
import { PageBase } from "./page-base.ts";

export class RoomPage extends PageBase {
  static override properties = { areaId: { attribute: false } };

  /** Data from the address: only looked up, never shown. */
  declare areaId: string | null;
  private readonly steady = new SteadyGroups();

  constructor() {
    super();
    this.areaId = null;
  }

  static override styles = [
    ...PageBase.styles,
    css`
      .room-c {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        grid-gap: 0 var(--sb-space-6);
      }
      @media (min-width: 1024px) {
        .room-c {
          grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
        }
      }
    `,
  ];

  protected override render(): TemplateResult {
    const home = this.home;
    if (home === undefined || home.freshness === "loading")
      return html`<p>${renderNotice("loading", this.language)}</p>`;
    const t = pageWords(this.language);
    const groups = this.steady.of(modelOf(home), this.areaId);
    if (groups.length === 0) return html`<p>${t.emptyRoom}</p>`;
    if (form.room === "a") return this.cells(groups.flatMap((group) => group.items));
    const section = (group: (typeof groups)[number]) => html`<section data-group=${group.name}>
      <h2>${t.groups[group.name]}</h2>
      ${this.cells(group.items)}
    </section>`;
    if (form.room === "b") return html`${groups.map(section)}`;
    const side = groups.filter((g) => ["entries", "devices", "readings"].includes(g.name));
    const main = groups.filter((g) => !side.includes(g));
    return html`<div class="room-c">
      <div>${main.map(section)}</div>
      <div>${side.map(section)}</div>
    </div>`;
  }
}

if (!customElements.get("snugboard-room-page"))
  customElements.define("snugboard-room-page", RoomPage);
