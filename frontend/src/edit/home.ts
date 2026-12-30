// <snugboard-edit-home>: the rooms while a person changes the home (contract 2.4). It stands in the
// place of the home page. Every room is a picture of its tile with three buttons under it; the tile
// can be dragged as well. Hidden rooms stay in their place, so they can be brought back.
//
// Nothing here is a control of the house: no lamp, no page behind a tile. Every change goes into the
// draft of the editor and is sent by nothing but Done. Names are hostile input and go in as text.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { nameStyles, renderName } from "../cards/base/text.ts";
import type { FloorGroup, HomeModel, Room } from "../data/types.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { type EditWords, editWords } from "../i18n/edit.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language } from "../i18n/messages.ts";
import { editIcon } from "../icons/edit-paths.ts";
import { firstIcon, iconStyles } from "../icons/first.ts";
import "../layout/grid.ts";
import type { ScreenType } from "../layout/screen.ts";
import { floorHeading } from "../pages/heading.ts";
import { homeStyles, securityStrip } from "../pages/home-page.ts";
import { Drag, type DragOwner, glide } from "./drag.ts";
import type { Editor } from "./editor.ts";
import { withRoomHidden } from "./layers.ts";
import { moved, orderBelow, withFloorOrder, withHiddenRooms } from "./rooms.ts";
import "./still-tile.ts";

/**
 * After a press on an arrow the room is somewhere else, and another room stands under the finger. For
 * this long a press on the arrow of another room does nothing (decision 0024).
 */
const SAME_PLACE_MS = 500;

export class EditHome extends LitElement implements DragOwner {
  static override properties = {
    home: { attribute: false },
    // The same object with something else in it: the shell draws only when it changed.
    editor: { attribute: false, hasChanged: () => true },
    language: {},
    screen: {},
  };

  declare home: HomeSnapshot | undefined;
  declare editor: Editor | null;
  declare language: Language;
  declare screen: ScreenType;

  private readonly drag = new Drag(this);
  /** The button that gets the focus back: moving an element takes it away. */
  private focusOn: { readonly room: string; readonly button: string } | null = null;
  private lastPress: { readonly room: string; readonly at: number } | null = null;

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
    this.screen = "phone";
  }

  static override styles = [
    baseStyles,
    focusStyles,
    iconStyles,
    nameStyles,
    homeStyles,
    css`
      .room {
        position: relative;
        cursor: grab;
        /* A finger that rests on a room must not select text or open a menu. */
        -webkit-user-select: none;
        user-select: none; /* floor-ok: the line before is for Safari */
        -webkit-touch-callout: none;
      }
      .face {
        display: flex;
        flex-direction: column;
        min-width: 0;
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .face[data-hidden] {
        background: none;
        border-style: dashed;
        border-color: var(--sb-text-muted);
      }
      /* The line around the room is the one of the face. */
      snugboard-still-tile {
        --sb-line: transparent;
        flex: 1 0 auto;
        display: grid;
        margin: calc(var(--sb-line-hairline) * -1);
      }
      .away {
        flex: 1 0 auto;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        min-height: var(--sb-height-tile-tablet);
        padding: var(--sb-space-4) var(--sb-space-5) var(--sb-space-2);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
      }
      .away .sb-name {
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
      }
      :host([screen="phone"]) .away {
        min-height: var(--sb-height-tile-phone);
        padding: var(--sb-space-3) var(--sb-space-3) var(--sb-space-1);
      }
      .tools {
        display: flex;
        flex-wrap: wrap;
      }
      button {
        display: flex;
        align-items: center;
        justify-content: center;
        min-width: var(--sb-height-tap-min);
        min-height: var(--sb-height-tap-min);
        padding: 0;
        background: none;
        color: var(--sb-text-primary);
        border: 0;
        border-radius: var(--sb-radius-card);
        font: inherit;
        font-size: var(--sb-font-size-meta);
        cursor: pointer;
        --sb-icon-size: var(--sb-icon-size-medium);
      }
      .hide {
        flex: 1 1 auto;
      }
      .hide .sb-icon {
        margin-right: var(--sb-space-1);
      }
      [aria-disabled="true"] {
        color: var(--sb-text-muted);
        cursor: default;
      }
      /* One arrow, turned to where the room goes: up and down in one column, else left and right. */
      .earlier .sb-icon {
        transform: rotate(var(--turn, 90deg));
      }
      .later .sb-icon {
        transform: rotate(calc(var(--turn, 90deg) + 180deg));
      }
      [role="list"][data-columns] .room {
        --turn: 0deg;
      }
      /* The room that somebody holds: above the others. */
      .room[data-held] {
        z-index: 1;
        cursor: grabbing;
      }
      .room[data-held] .face {
        background: var(--sb-surface-control);
        border-color: var(--sb-accent);
        box-shadow: 0 var(--sb-space-1) var(--sb-space-6) var(--sb-scrim);
      }
      /* Another floor is no place for it. */
      :host([data-strayed]) .room[data-held] .face {
        border-color: var(--sb-text-muted);
        border-style: dashed;
      }
      .unseen {
        position: absolute;
        width: var(--sb-line-hairline);
        height: var(--sb-line-hairline);
        overflow: hidden;
        clip: rect(0 0 0 0);
        white-space: nowrap;
      }
      @media (prefers-reduced-motion: no-preference) {
        .room {
          transition: transform var(--sb-duration-normal) var(--sb-easing-standard);
        }
        .room[data-held],
        .room[data-landing] {
          transition: none;
        }
        /* For less than three seconds, once: it says that things can be moved now, and movement
           that goes on makes a page hard to read (WCAG 2.2.2). */
        :host([data-shake]:not([data-dragging])) .face {
          animation: shake var(--sb-duration-slow) ease-in-out 8 alternate;
        }
        :host([data-shake]) .room:nth-child(even) .face {
          animation-direction: alternate-reverse;
        }
        @keyframes shake {
          from {
            transform: rotate(-0.4deg);
          }
          to {
            transform: rotate(0.4deg);
          }
        }
      }
    `,
  ];

  get groups(): readonly HTMLElement[] {
    return Array.from(this.renderRoot.querySelectorAll<HTMLElement>("section"));
  }

  group(thing: HTMLElement): readonly HTMLElement[] {
    const list = thing.closest("snugboard-grid");
    return Array.from(list?.querySelectorAll<HTMLElement>(".room") ?? []);
  }

  dropped(thing: HTMLElement, from: number, to: number, strayed: boolean): void {
    const id = thing.dataset.room ?? "";
    if (strayed) this.say((t, name, floor) => t.home.stays(name, floor), id);
    else if (from !== to) this.putAt(id, to);
  }

  private get model(): HomeModel | undefined {
    const { home, editor } = this;
    return home === undefined || home.freshness === "loading" || editor === null
      ? undefined
      : withHiddenRooms(editor.preview(home));
  }

  private get ready(): boolean {
    return this.editor?.phase === "editing";
  }

  /** Puts a sentence in the bar at the bottom, where everybody sees it and a screen reader says it. */
  private say(sentence: (t: EditWords, name: string, floor: string) => string, id: string): void {
    const model = this.model;
    const room = model?.rooms.get(id);
    if (model === undefined || room === undefined) return;
    const floor = model.floors.find((group) => group.roomIds.includes(id));
    const unnamed = firstMessagesFor(this.language).tile.unnamed;
    this.editor?.say(sentence(editWords(this.language), room.name || unnamed, floor?.name ?? ""));
  }

  /** Puts a room at another place on its floor. */
  private putAt(id: string, to: number): void {
    const { editor, home } = this;
    const floor = this.model?.floors.find((group) => group.roomIds.includes(id));
    if (editor === null || home === undefined || floor === undefined || !this.ready) return;
    const from = floor.roomIds.indexOf(id);
    if (to < 0 || to >= floor.roomIds.length || to === from) return;
    const order = moved(floor.roomIds, from, to);
    editor.change((settings, below) =>
      withFloorOrder(settings, order, orderBelow(home, below, floor.id)),
    );
    this.say((t, name, on) => t.home.moved(name, to + 1, order.length, on), id);
  }

  private onArrow(event: MouseEvent, id: string, to: number): void {
    // `detail` is 0 for a keyboard and for a screen reader: those stay on their room.
    const last = this.lastPress;
    const now = performance.now();
    if (event.detail > 0 && last && last.room !== id && now - last.at < SAME_PLACE_MS) return;
    this.lastPress = { room: id, at: now };
    this.keepFocus(event, id);
    const thing = (event.currentTarget as HTMLElement).closest<HTMLElement>(".room");
    if (thing !== null) glide(this, this.group(thing), () => this.putAt(id, to));
  }

  private keepFocus(event: Event, room: string): void {
    const button = (event.currentTarget as HTMLElement).classList[0];
    if (button !== undefined) this.focusOn = { room, button };
  }

  private setHidden(id: string, hidden: boolean): void {
    if (!this.ready) return;
    this.editor?.change((settings, below) => withRoomHidden(settings, below, id, hidden));
    this.say((t, name) => (hidden ? t.home.nowHidden(name) : t.home.nowShown(name)), id);
  }

  protected override willUpdate(): void {
    // Once, when the rooms can be changed.
    if (this.ready) this.setAttribute("data-shake", "");
  }

  protected override updated(_changed: PropertyValues): void {
    const { focusOn } = this;
    this.focusOn = null;
    if (focusOn === null) return;
    for (const room of Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".room")))
      if (room.dataset.room === focusOn.room)
        room.querySelector<HTMLElement>(`.${focusOn.button}`)?.focus({ preventScroll: true });
  }

  private room(room: Room, index: number, floor: FloorGroup): TemplateResult {
    const t = editWords(this.language).home;
    const unnamed = firstMessagesFor(this.language).tile.unnamed;
    const name = room.name || unnamed;
    const hidden = this.editor?.isHidden(room.id) === true;
    const last = floor.roomIds.length - 1;
    const arrow = (kind: "earlier" | "later", label: string, to: number, stop: boolean) => html`
      <button
        type="button"
        class=${kind}
        aria-label=${label}
        aria-disabled=${stop || !this.ready ? "true" : nothing}
        @click=${(event: MouseEvent) => this.onArrow(event, room.id, to)}
      >${firstIcon("back")}</button>`;
    return html`<div
      class="room"
      role="listitem"
      data-room=${room.id}
      @pointerdown=${this.drag.press}
      @contextmenu=${this.drag.noMenu}
    >
      <div class="face" ?data-hidden=${hidden}>
        ${
          hidden
            ? html`<div class="away">${renderName(name, unnamed)}<span>${t.hidden}</span></div>`
            : html`<span class="unseen">${name}</span>
              <snugboard-still-tile
                .home=${this.home}
                area-id=${room.id}
                language=${this.language}
                ?compact=${this.screen === "phone"}
              ></snugboard-still-tile>`
        }
        <div class="tools">
          ${arrow("earlier", t.earlier(name), index - 1, index === 0)}
          ${arrow("later", t.later(name), index + 1, index === last)}
          <button
            type="button"
            class="hide"
            aria-label=${hidden ? t.showRoom(name) : t.hideRoom(name)}
            aria-disabled=${this.ready ? nothing : "true"}
            @click=${(event: Event) => {
              this.keepFocus(event, room.id);
              this.setHidden(room.id, !hidden);
            }}
          >${editIcon(hidden ? "visible" : "hidden")}${hidden ? t.showWord : t.hideWord}</button>
        </div>
      </div>
    </div>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const model = this.model;
    if (model === undefined) return nothing;
    const words = firstMessagesFor(this.language).shell;
    const floors = model.floors.filter((floor) => floor.roomIds.length > 0);
    // An alarm shows here too, as words: it leads nowhere while somebody changes the home.
    return html`${securityStrip(model, this.language, null)}<snugboard-grid class="floors" spans=${floors.map((floor) => floor.roomIds.length).join()}>${repeat(
      floors,
      (floor) => floor.id,
      (floor) => html`<section data-span=${floor.roomIds.length}>
        <h2 dir="auto">${floorHeading(floor, model, words)}</h2>
        <snugboard-grid role="list" spans=${floor.roomIds.length}>${repeat(
          floor.roomIds,
          String,
          (id, index) => {
            const room = model.rooms.get(id);
            return room === undefined ? nothing : this.room(room, index, floor);
          },
        )}</snugboard-grid>
      </section>`,
    )}</snugboard-grid>`;
  }
}

if (!customElements.get("snugboard-edit-home")) {
  customElements.define("snugboard-edit-home", EditHome);
}
