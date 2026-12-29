// <snugboard-kind-page>: the lamps and the climate of the whole house, by floor and room (contract
// 1.9, section 5). A room without such things is left out.
import { html, nothing, type TemplateResult } from "lit";
import { renderNotice } from "../cards/base/notice.ts";
import { modelOf } from "../data/cache.ts";
import type { ItemKind } from "../data/kinds.ts";
import { meaning } from "../data/meaning.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { type PageWords, pageWords } from "../i18n/pages.ts";
import { PageBase } from "./page-base.ts";

const LAMPS: readonly ItemKind[] = ["light_group", "light"];
const CLIMATE: readonly ItemKind[] = ["temperature", "humidity", "fan"];

const pick = (items: readonly Item[], kinds: readonly ItemKind[]) =>
  kinds.flatMap((kind) => items.filter((item) => item.kind === kind));

export class KindPage extends PageBase {
  static override properties = { page: {} };

  declare page: "lamps" | "climate";

  constructor() {
    super();
    this.page = "lamps";
  }

  /** "2 of 5 on", counted as the room tile counts, and how many say nothing. */
  private count(items: readonly Item[], t: PageWords): string {
    const on = items.filter((item) => meaning(item) === "on").length;
    const silent = items.filter((item) => meaning(item) === "unreported").length;
    if (silent === items.length) return t.silent(silent);
    const words = t.on(on, items.length);
    return silent === 0 ? words : `${words}, ${t.silent(silent)}`;
  }

  private rooms(model: HomeModel, kinds: readonly ItemKind[], t: PageWords): TemplateResult[] {
    const lamps = this.page === "lamps";
    const block = (name: string, items: readonly Item[]) => html`<h3>
        <span dir="auto">${name}</span>${
          lamps ? html`<span class="count">${this.count(items, t)}</span>` : nothing
        }
      </h3>
      ${this.cells(items)}`;
    const shell = firstMessagesFor(this.language).shell;
    const out: TemplateResult[] = [];
    for (const floor of model.floors) {
      const rooms = floor.roomIds
        .map((id) => model.rooms.get(id))
        .map((room) => ({ name: room?.name || t.room, items: pick(room?.items ?? [], kinds) }))
        .filter((room) => room.items.length > 0);
      if (rooms.length === 0) continue;
      out.push(html`<section>
        <h2 dir="auto">${floor.name || shell.otherRooms}</h2>
        ${rooms.map((room) => block(room.name, room.items))}
      </section>`);
    }
    const loose = pick(model.unassigned, kinds);
    if (loose.length > 0)
      out.push(html`<section><h2>${t.noRoom}</h2>${this.cells(loose)}</section>`);
    return out;
  }

  protected override render(): TemplateResult {
    const home = this.home;
    if (home === undefined || home.freshness === "loading")
      return html`<p>${renderNotice("loading", this.language)}</p>`;
    const t = pageWords(this.language);
    const model = modelOf(home);
    if (this.page === "lamps") {
      const rooms = this.rooms(model, LAMPS, t);
      return rooms.length === 0 ? html`<p>${t.noLamps}</p>` : html`${rooms}`;
    }
    const shown = model.floors
      .flatMap((floor) => floor.roomIds)
      .flatMap((id) => model.rooms.get(id)?.items ?? [])
      .concat(model.unassigned);
    const thermostats = pick(shown, ["climate"]);
    const rooms = this.rooms(model, CLIMATE, t);
    if (thermostats.length + rooms.length === 0) return html`<p>${t.noClimate}</p>`;
    return html`${
      thermostats.length === 0
        ? nothing
        : html`<section><h2>${t.thermostats}</h2>${this.cells(thermostats)}</section>`
    }${rooms}`;
  }
}

if (!customElements.get("snugboard-kind-page"))
  customElements.define("snugboard-kind-page", KindPage);
