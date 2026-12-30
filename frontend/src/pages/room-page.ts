// <snugboard-room-page>: everything of one room, the important things first (contract 1.9, section 5).
// With `areaId` null it shows the things that are in no room.
import { html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { renderNotice } from "../cards/base/notice.ts";
import { modelOf } from "../data/cache.ts";
import { type GroupName, SteadyGroups } from "../data/order.ts";
import { messagesFor } from "../i18n/index.ts";
import { PageBase } from "./page-base.ts";
import { QuietOrder } from "./quiet-order.ts";

const LEFT: readonly GroupName[] = ["attention", "lights", "climate", "covers"];
const RIGHT: readonly GroupName[] = ["media", "entries", "devices", "readings"];

export class RoomPage extends PageBase {
  static override properties = { areaId: { attribute: false } };

  /** Data from the address: only looked up, never shown. */
  declare areaId: string | null;
  private readonly steady = new SteadyGroups();

  constructor() {
    super();
    this.areaId = null;
    new QuietOrder(
      this,
      () => {
        this.steady.again();
        this.requestUpdate();
      },
      () => this.home?.freshness !== "live",
    );
  }

  protected override render(): TemplateResult {
    const home = this.home;
    if (home === undefined || home.freshness === "loading")
      return html`<p>${renderNotice("loading", this.language)}</p>`;
    const t = messagesFor(this.language).pages.rooms;
    const groups = this.steady.of(modelOf(home), this.areaId);
    if (groups.length === 0) return html`<p>${t.emptyRoom}</p>`;
    // One kind of thing needs no heading: the title of the page says enough.
    const [only] = groups;
    if (groups.length === 1 && only !== undefined && only.name !== "attention")
      return this.cells(only.items);
    // Two columns when there is room (decision 0025): what people operate, and what they look at.
    const column = (names: readonly GroupName[]) => {
      const mine = groups.filter((group) => names.includes(group.name));
      return mine.length === 0
        ? nothing
        : html`<div class="column">${repeat(
            mine,
            (group) => group.name,
            (group) => html`<section data-group=${group.name}>
              <h2>${t.groups[group.name]}</h2>
              ${group.name === "attention" ? this.inOrder(group.items) : this.cells(group.items)}
            </section>`,
          )}</div>`;
    };
    // The order of the sections is fixed and the first column comes first, so the order on a phone,
    // the order on the screen and the order of focus are one order.
    return html`<div class="columns">${column(LEFT)}${column(RIGHT)}</div>`;
  }
}

if (!customElements.get("snugboard-room-page"))
  customElements.define("snugboard-room-page", RoomPage);
