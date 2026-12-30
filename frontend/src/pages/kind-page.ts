// <snugboard-kind-page>: the lamps and the climate of the whole house, by floor and room (contract
// 1.9, section 5). A room without such things is left out.
import { css, html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { renderNotice } from "../cards/base/notice.ts";
import { modelOf } from "../data/cache.ts";
import { countedLights } from "../data/groups.ts";
import type { ItemKind } from "../data/kinds.ts";
import { meaning } from "../data/meaning.ts";
import { inOwnOrder, ofKinds, orderOf } from "../data/order.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { messagesFor } from "../i18n/index.ts";
import type { PageWords } from "../i18n/messages-pages.ts";
import { cellCount } from "./cells.ts";
import { floorHeading } from "./heading.ts";
import { PageBase } from "./page-base.ts";
import { KeepCells } from "./quiet-order.ts";

const LAMPS: readonly ItemKind[] = ["light_group", "light"];
const CLIMATE: readonly ItemKind[] = ["temperature", "humidity", "fan"];

type Section = { readonly id: string; readonly shown: TemplateResult };

const sections = (all: readonly Section[]): TemplateResult =>
  html`${repeat(
    all,
    (section) => section.id,
    (section) => section.shown,
  )}`;

export class KindPage extends PageBase {
  static override properties = { page: {} };

  static override styles = [
    ...PageBase.styles,
    css`
      h3 {
        justify-content: flex-start;
      }
      .count {
        margin-left: var(--sb-space-2);
      }
      .rooms {
        grid-row-gap: 0;
        align-items: start;
      }
    `,
  ];

  declare page: "lamps" | "climate";

  constructor() {
    super();
    this.page = "lamps";
    new KeepCells(this);
  }

  /** "2 of 5 on", counted as the room tile counts, and how many say nothing. */
  private count(items: readonly Item[], model: HomeModel, t: PageWords): string {
    const lamps = countedLights(items, model);
    const on = lamps.filter((item) => meaning(item) === "on").length;
    const silent = lamps.filter((item) => meaning(item) === "unreported").length;
    if (silent === 0) return t.on(on, lamps.length);
    // floor-ok: silent is our own word, not a browser API
    const quiet = t.silent(silent);
    return silent === lamps.length ? quiet : `${t.on(on, lamps.length)}, ${quiet}`;
  }

  /** By floor and room. Every room keeps its own elements when the order changes. */
  private rooms(model: HomeModel, kinds: readonly ItemKind[], t: PageWords): Section[] {
    const lamps = this.page === "lamps";
    const block = (
      name: string,
      items: readonly Item[],
    ) => html`<div class="room" data-span=${cellCount(items)}><h3>
        <span dir="auto">${name}</span>${
          lamps ? html`<span class="count">${this.count(items, model, t)}</span>` : nothing
        }
      </h3>
      ${this.cells(items)}</div>`;
    const shell = firstMessagesFor(this.language).shell;
    const out: Section[] = [];
    for (const floor of model.floors) {
      const rooms = floor.roomIds
        .map((id) => ({ id, room: model.rooms.get(id) }))
        .map(({ id, room }) => ({
          id,
          name: room?.name || t.room,
          items: inOwnOrder(ofKinds(room?.items ?? [], kinds), orderOf(model, id)),
        }))
        .filter((room) => room.items.length > 0);
      if (rooms.length === 0) continue;
      out.push({
        id: `floor ${floor.id}`,
        shown: html`<section>
        <h2 dir="auto">${floorHeading(floor, model, shell)}</h2>
        <snugboard-grid class="rooms" spans=${rooms.map((room) => cellCount(room.items)).join()}>${repeat(
          rooms,
          (room) => room.id,
          (room) => block(room.name, room.items),
        )}</snugboard-grid>
      </section>`,
      });
    }
    const loose = ofKinds(model.unassigned, kinds);
    if (loose.length > 0)
      out.push({
        id: "loose",
        shown: html`<section><h2>${t.noRoom}</h2>${this.cells(loose)}</section>`,
      });
    return out;
  }

  protected override render(): TemplateResult {
    const home = this.home;
    if (home === undefined || home.freshness === "loading")
      return html`<p>${renderNotice("loading", this.language)}</p>`;
    const t = messagesFor(this.language).pages.rooms;
    const model = modelOf(home);
    if (this.page === "lamps") {
      const rooms = this.rooms(model, LAMPS, t);
      return rooms.length === 0 ? html`<p>${t.noLamps}</p>` : sections(rooms);
    }
    const shown: Item[] = [];
    for (const floor of model.floors)
      for (const id of floor.roomIds) shown.push(...(model.rooms.get(id)?.items ?? []));
    shown.push(...model.unassigned);
    const thermostats = ofKinds(shown, ["climate"]);
    const rooms = this.rooms(model, CLIMATE, t);
    if (thermostats.length + rooms.length === 0) return html`<p>${t.noClimate}</p>`;
    return html`${
      thermostats.length === 0
        ? nothing
        : html`<section><h2>${t.thermostats}</h2>${this.cells(thermostats)}</section>`
    }${sections(rooms)}`;
  }
}

if (!customElements.get("snugboard-kind-page"))
  customElements.define("snugboard-kind-page", KindPage);
