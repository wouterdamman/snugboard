// <snugboard-edit-room>: the things of one room while a person changes its page (contract 2.5a). A file
// of its own on top of the edit mode. Every thing is a line with its name and four buttons; it can be
// dragged as well. Hidden things stay in their place, so they can be brought back.
//
// Nothing here is a control of the house. Every change goes into the draft of the editor and is sent
// by nothing but Done. Names, also the ones that somebody typed here, go in as text.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import "../app/shared.ts";
import { KIND_ICONS } from "../cards/base/kind-icons.ts";
import { nameStyles, renderName } from "../cards/base/text.ts";
import { isRow } from "../cards/card-for.ts";
import type { GroupName } from "../data/order.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { cleanName } from "../home/text.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { messagesFor } from "../i18n/index.ts";
import type { Language } from "../i18n/messages.ts";
import type { RoomWords } from "../i18n/room.ts";
import { editIcon } from "../icons/edit-paths.ts";
import { firstIcon, iconStyles } from "../icons/first.ts";
import { icon } from "../icons/icons.ts";
import { Drag, type DragOwner, glide } from "./drag.ts";
import type { Editor } from "./editor.ts";
import { foldStyles, renderFold } from "./fold.ts";
import type { Layer } from "./layers.ts";
import type { Pick } from "./pick-list.ts";
import "./pick-list.ts";
import {
  automatic,
  canBeControl,
  canLightUp,
  controlsIn,
  extraIds,
  inUseIds,
  NAME_LIMIT,
  nameIn,
  roomGroups,
  withExtra,
  withHiddenItems,
  withInUse,
  withItemHidden,
  withItemsOrder,
  withName,
} from "./room.ts";
import { moved } from "./rooms.ts";

/** After a press on an arrow another thing stands under the finger (decision 0024). */
const SAME_PLACE_MS = 500;

export class EditRoom extends LitElement implements DragOwner {
  static override properties = {
    home: { attribute: false },
    // The same object with something else in it: the shell draws only when it changed.
    editor: { attribute: false, hasChanged: () => true },
    areaId: { attribute: false },
    language: {},
    words: { attribute: false },
    open: { state: true },
    naming: { state: true },
  };

  declare home: HomeSnapshot | undefined;
  declare editor: Editor | null;
  /** From the address: only looked up. Null: the things that have no room. */
  declare areaId: string | null;
  declare language: Language;
  declare words: RoomWords;
  declare private open: ReadonlySet<string>;
  /** The things whose box for a name is open. */
  declare private naming: ReadonlySet<string>;

  private readonly drag = new Drag(this);
  /** What gets the focus after drawing: moving an element takes it away. */
  private focusOn: { readonly id: string; readonly part: string } | null = null;
  private lastPress: { readonly id: string; readonly at: number } | null = null;

  constructor() {
    super();
    this.editor = null;
    this.areaId = null;
    this.language = "en";
    this.open = new Set();
    this.naming = new Set();
  }

  static override styles = [
    baseStyles,
    focusStyles,
    iconStyles,
    nameStyles,
    foldStyles,
    css`
      :host {
        display: block;
        max-width: calc(var(--sb-height-tile-tablet) * 6);
      }
      p {
        margin: 0 0 var(--sb-space-3);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-body);
        overflow-wrap: anywhere;
      }
      .group > h2 {
        margin: var(--sb-space-6) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
        color: var(--sb-text-secondary);
      }
      .groups {
        margin-bottom: var(--sb-space-7);
      }
      .list + .list {
        margin-top: var(--sb-space-3);
      }
      .thing {
        position: relative;
        cursor: grab;
        -webkit-user-select: none;
        user-select: none; /* floor-ok: the line before is for Safari */
        -webkit-touch-callout: none;
      }
      .thing + .thing {
        margin-top: var(--sb-space-1);
      }
      .face {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        padding: var(--sb-space-1) var(--sb-space-1) var(--sb-space-1) var(--sb-space-4);
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .face[data-hidden] {
        background: none;
        border-style: dashed;
        border-color: var(--sb-text-muted);
        color: var(--sb-text-secondary);
      }
      .what {
        flex: 1 1 calc(var(--sb-height-tile-tablet) * 1.3);
        display: flex;
        align-items: center;
        min-width: 0;
        min-height: var(--sb-height-tap-min);
        font-size: var(--sb-font-size-body);
        --sb-icon-size: var(--sb-icon-size-medium);
      }
      .what > .sb-icon {
        flex: none;
        margin-right: var(--sb-space-3);
        color: var(--sb-text-secondary);
      }
      .words {
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .note {
        display: block;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
      }
      .tools {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
      }
      .tools button {
        display: flex;
        align-items: center;
        justify-content: center;
        min-width: var(--sb-height-tap-min);
        min-height: var(--sb-height-tap-min);
        padding: 0 var(--sb-space-2);
        background: none;
        color: var(--sb-text-primary);
        border: 0;
        border-radius: var(--sb-radius-card);
        font: inherit;
        font-size: var(--sb-font-size-meta);
        cursor: pointer;
        --sb-icon-size: var(--sb-icon-size-medium);
      }
      .tools .sb-icon + span {
        margin-left: var(--sb-space-1);
      }
      .tools [aria-disabled="true"] {
        color: var(--sb-text-muted);
        cursor: default;
      }
      .earlier .sb-icon {
        transform: rotate(90deg);
      }
      .later .sb-icon {
        transform: rotate(270deg);
      }
      .thing[data-held] {
        z-index: 1;
        cursor: grabbing;
      }
      .thing[data-held] .face {
        background: var(--sb-surface-control);
        border-color: var(--sb-accent);
        box-shadow: 0 var(--sb-space-1) var(--sb-space-6) var(--sb-scrim);
      }
      :host([data-strayed]) .thing[data-held] .face {
        border-color: var(--sb-text-muted);
        border-style: dashed;
      }
      .naming {
        flex: 0 0 100%;
        padding: 0 var(--sb-space-3) var(--sb-space-2) 0;
      }
      .name-box {
        display: block;
        font-size: var(--sb-font-size-body);
      }
      input[type="text"] {
        display: block;
        box-sizing: border-box;
        width: 100%;
        min-height: var(--sb-height-control);
        margin: var(--sb-space-1) 0;
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-text-secondary);
        border-radius: var(--sb-radius-control);
        font: inherit;
      }
      .choice {
        position: relative;
        display: flex;
        align-items: center;
        min-height: var(--sb-height-row);
        font-size: var(--sb-font-size-body);
      }
      .choice input {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        opacity: 0;
        cursor: pointer;
      }
      .dot {
        flex: none;
        box-sizing: border-box;
        width: var(--sb-space-6);
        height: var(--sb-space-6);
        margin-right: var(--sb-space-4);
        border: var(--sb-line-strong) solid var(--sb-text-secondary);
        border-radius: var(--sb-radius-round);
      }
      input:checked + .dot {
        border: var(--sb-space-2) solid var(--sb-accent);
      }
      input:focus + .dot {
        outline: var(--sb-line-ring-width) solid var(--sb-focus);
        outline-offset: var(--sb-line-ring-offset);
      }
      input:focus:not(:focus-visible) + .dot {
        outline: none;
      }
      @media (prefers-reduced-motion: no-preference) {
        .thing {
          transition: transform var(--sb-duration-normal) var(--sb-easing-standard);
        }
        .thing[data-held],
        .thing[data-landing] {
          transition: none;
        }
      }
    `,
  ];

  // What the drag asks.

  get groups(): readonly HTMLElement[] {
    return Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".list"));
  }

  group(thing: HTMLElement): readonly HTMLElement[] {
    return Array.from(thing.parentElement?.querySelectorAll<HTMLElement>(".thing") ?? []);
  }

  dropped(thing: HTMLElement, from: number, to: number, strayed: boolean): void {
    const id = thing.dataset.id ?? "";
    if (strayed) this.say(this.words.stays(this.nameOf(id)));
    else if (from !== to) this.putAt(id, to);
  }

  private get ready(): boolean {
    return this.editor?.phase === "editing";
  }

  private get model(): HomeModel | undefined {
    const { home, editor } = this;
    return home === undefined || home.freshness === "loading" || editor === null
      ? undefined
      : withHiddenItems(editor.preview(home));
  }

  private nameOf(id: string): string {
    return this.model?.items.get(id)?.name ?? "";
  }

  private roomName(model: HomeModel, id: string | null): string {
    const words = firstMessagesFor(this.language);
    const room = id === null ? undefined : model.rooms.get(id);
    return room === undefined ? words.shell.loose : room.name || words.tile.unnamed;
  }

  private say(sentence: string): void {
    this.editor?.say(sentence);
  }

  private change(next: (settings: Layer, below: Layer) => Layer): void {
    if (this.ready) this.editor?.change(next);
  }

  /** The things as the page shows them: per kind the cards, and then the lines. */
  private lists(model: HomeModel): { name: GroupName; lists: readonly (readonly Item[])[] }[] {
    return roomGroups(model, this.areaId).map(({ name, items }) => ({
      name,
      lists: [items.filter((item) => !isRow(item)), items.filter(isRow)].filter(
        (list) => list.length > 0,
      ),
    }));
  }

  private putAt(id: string, to: number): void {
    const { model, home, areaId } = this;
    if (model === undefined || home === undefined || areaId === null || !this.ready) return;
    const groups = this.lists(model);
    const group = groups.find(({ lists }) => lists.some((list) => list.some((i) => i.id === id)));
    const list = group?.lists.find((one) => one.some((item) => item.id === id));
    if (group === undefined || list === undefined || to < 0 || to >= list.length) return;
    const from = list.findIndex((item) => item.id === id);
    if (from === to) return;
    const next = moved(list, from, to);
    const order: string[] = [];
    for (const one of group.lists)
      for (const item of one === list ? next : one) order.push(item.id);
    this.change((settings, below) => withItemsOrder(settings, below, home, areaId, order));
    this.say(this.words.moved(this.nameOf(id), to + 1, list.length));
  }

  private onArrow(event: MouseEvent, id: string, to: number): void {
    // `detail` is 0 for a keyboard and for a screen reader: those stay on their thing.
    const last = this.lastPress;
    const now = performance.now();
    if (event.detail > 0 && last && last.id !== id && now - last.at < SAME_PLACE_MS) return;
    this.lastPress = { id, at: now };
    const button = event.currentTarget as HTMLElement;
    this.focusOn = { id, part: button.classList[0] ?? "" };
    const thing = button.closest<HTMLElement>(".thing");
    if (thing !== null) glide(this, this.group(thing), () => this.putAt(id, to));
  }

  private tidy(item: Item, hidden: boolean): void {
    if (!this.ready) return;
    this.focusOn = { id: item.id, part: "hide" };
    this.change((settings, below) => withItemHidden(settings, below, item.id, hidden));
    this.say((hidden ? this.words.nowHidden : this.words.nowShown)(item.name));
  }

  private takeAway(model: HomeModel, item: Item): void {
    const { areaId } = this;
    if (areaId === null || !this.ready) return;
    this.focusOn = { id: "", part: "part" };
    this.change((settings, below) => withExtra(settings, below, areaId, item.id, false));
    this.say(this.words.nowAway(item.name, this.roomName(model, item.roomId)));
  }

  private turnNaming(id: string): void {
    const naming = new Set(this.naming);
    if (!naming.delete(id)) {
      naming.add(id);
      this.focusOn = { id, part: "own-name" };
    }
    this.naming = naming;
  }

  /** A box for a name. Empty: the name that is there without this layer. */
  private nameBox(
    kind: "rooms" | "items",
    id: string,
    label: string,
    original: string,
  ): TemplateResult {
    const { editor } = this;
    // What shows when this layer says nothing: the name for everybody, else the one of Home Assistant.
    const without = nameIn(editor?.below ?? {}, kind, id) || original;
    return html`<label class="name-box">${label}<input
        type="text"
        class="own-name"
        dir="auto"
        autocomplete="off"
        maxlength=${NAME_LIMIT}
        placeholder=${without}
        ?readonly=${!this.ready}
        .value=${nameIn(editor?.settings ?? {}, kind, id)}
        @change=${(event: Event) => {
          const box = event.target as HTMLInputElement;
          const typed = cleanName(box.value) ?? "";
          this.change((settings) => withName(settings, kind, id, typed, without));
          // What is not stored does not look stored.
          box.value = nameIn(this.editor?.settings ?? {}, kind, id);
        }}
      ></label><span class="note" dir="auto">${this.words.nameHelp(original)}</span>`;
  }

  private thing(model: HomeModel, item: Item, index: number, count: number): TemplateResult {
    const t = this.words;
    const { name } = item;
    const unnamed = firstMessagesFor(this.language).tile.unnamed;
    const hidden = this.editor?.settingsNow().hiddenItems.has(item.id) === true;
    const extra = item.roomId !== this.areaId;
    const naming = this.naming.has(item.id);
    const off = this.ready ? nothing : "true";
    const arrow = (kind: "earlier" | "later", label: string, to: number) => html`<button
      type="button"
      class=${kind}
      aria-label=${label}
      aria-disabled=${to < 0 || to >= count || !this.ready ? "true" : nothing}
      @click=${(event: MouseEvent) => this.onArrow(event, item.id, to)}
    >${firstIcon("back")}</button>`;
    const note = [
      ...(extra ? [t.from(this.roomName(model, item.roomId))] : []),
      ...(hidden ? [t.hidden] : []),
    ].join(", ");
    return html`<div
      class="thing"
      role="listitem"
      data-id=${item.id}
      @pointerdown=${this.areaId === null || naming ? nothing : this.drag.press}
      @contextmenu=${naming ? nothing : this.drag.noMenu}
    >
      <div class="face" ?data-hidden=${hidden}>
        <div class="what">${icon(KIND_ICONS[item.kind])}<span class="words">${renderName(name, unnamed)}${
          note === "" ? nothing : html`<span class="note" dir="auto">${note}</span>`
        }</span></div>
        <div class="tools">
          ${
            this.areaId === null || count < 2
              ? nothing
              : [
                  arrow("earlier", t.earlier(name), index - 1),
                  arrow("later", t.later(name), index + 1),
                ]
          }
          <button
            type="button"
            class="rename"
            aria-label=${t.rename(name)}
            aria-expanded=${naming ? "true" : "false"}
            @click=${() => this.turnNaming(item.id)}
          >${t.nameWord}</button>
          ${
            extra
              ? html`<button
                  type="button"
                  class="hide"
                  aria-label=${t.away(name)}
                  aria-disabled=${off}
                  @click=${() => this.takeAway(model, item)}
                >${t.awayWord}</button>`
              : html`<button
                  type="button"
                  class="hide"
                  aria-label=${hidden ? t.showThing(name) : t.hideThing(name)}
                  aria-disabled=${off}
                  @click=${() => this.tidy(item, !hidden)}
                >${editIcon(hidden ? "visible" : "hidden")}<span>${hidden ? t.showWord : t.hideWord}</span></button>`
          }
        </div>
        ${
          naming
            ? html`<div class="naming">${this.nameBox(
                "items",
                item.id,
                t.nameOf(name),
                cleanName(item.entity.name) ?? item.id,
              )}</div>`
            : nothing
        }
      </div>
    </div>`;
  }

  private picks(
    model: HomeModel,
    items: readonly Item[],
    chosen: readonly string[],
  ): readonly Pick[] {
    const known = new Set(items.map(({ id }) => id));
    const pickOf = (item: Item): Pick => ({
      id: item.id,
      name: item.name,
      where: this.roomName(model, item.roomId),
    });
    const others = chosen
      .filter((id) => !known.has(id))
      .map((id) => {
        const item = model.items.get(id);
        return item === undefined
          ? { id, name: cleanName(id) ?? "", where: this.words.gone }
          : pickOf(item);
      });
    return [...others, ...items.map(pickOf)];
  }

  private pickList(
    things: readonly Pick[],
    chosen: readonly string[],
    none: string,
    pick: (id: string, on: boolean) => void,
  ): TemplateResult {
    const t = this.words;
    if (things.length === 0) return html`<p>${none}</p>`;
    return html`<snugboard-pick-list
      switches
      .things=${things}
      .chosen=${chosen}
      ?usable=${this.ready}
      search=${t.search}
      unnamed=${firstMessagesFor(this.language).tile.unnamed}
      none=${t.nothingFound}
      .more=${t.more}
      @pick=${(event: CustomEvent<{ id: string; on: boolean }>) => pick(event.detail.id, event.detail.on)}
    ></snugboard-pick-list>`;
  }

  private fold(key: string, title: string, count: string, body: () => TemplateResult) {
    const turn = (open: ReadonlySet<string>) => {
      this.open = open;
    };
    return renderFold({ key, title, count, body, open: this.open, turn });
  }

  /** Every thing that a page can show, first the ones of this room. */
  private visible(model: HomeModel, areaId: string): { own: readonly Item[]; others: Item[] } {
    const others: Item[] = [];
    model.rooms.forEach((room) => {
      if (room.id !== areaId) others.push(...room.items);
    });
    others.push(...model.unassigned);
    return { own: model.rooms.get(areaId)?.items ?? [], others };
  }

  private extras(model: HomeModel, editor: Editor, areaId: string): TemplateResult {
    const t = this.words;
    const chosen = this.chosenExtras(model, editor, areaId, false);
    return this.fold("extra", t.extra.title, t.chosen(chosen.length), () => {
      const others = this.visible(model, areaId).others.filter((item) => !canBeControl(item));
      const things = this.picks(model, others, chosen);
      return html`<p>${t.extra.text}</p>
        ${this.pickList(things, chosen, t.extra.none, (id, on) =>
          this.change((settings, below) => withExtra(settings, below, areaId, id, on)),
        )}`;
    });
  }

  /** One list in the settings, in two parts on the screen: what can be operated has a part of its own. */
  private chosenExtras(model: HomeModel, editor: Editor, areaId: string, controls: boolean) {
    return extraIds(editor.settings, editor.below, areaId).filter((id) => {
      const item = model.items.get(id);
      return (item !== undefined && canBeControl(item)) === controls;
    });
  }

  private controls(model: HomeModel, editor: Editor, areaId: string): TemplateResult {
    const t = this.words;
    const chosen = this.chosenExtras(model, editor, areaId, true);
    return this.fold("controls", t.controls.title, t.chosen(chosen.length), () => {
      const things = this.picks(model, controlsIn(model), chosen);
      return html`<p>${t.controls.text}</p>
        ${this.pickList(things, chosen, t.controls.none, (id, on) =>
          this.change((settings, below) => withExtra(settings, below, areaId, id, on)),
        )}`;
    });
  }

  private light(model: HomeModel, editor: Editor, areaId: string): TemplateResult {
    const t = this.words.light;
    const { settings, below } = editor;
    const chosen = inUseIds(settings, below, areaId);
    const under = inUseIds({}, below, areaId);
    const mine = inUseIds(settings, {}, areaId) !== undefined;
    const { own, others } = this.visible(model, areaId);
    const count = !mine
      ? under === undefined
        ? t.autoShort
        : t.asHouse
      : chosen?.length === 0
        ? t.never
        : this.words.chosen(chosen?.length ?? 0);
    const choice = (label: string, on: boolean, ids: () => readonly string[] | null) => html`<label
      class="choice"
      ><input
        type="radio"
        name="light"
        .checked=${on}
        ?disabled=${!this.ready}
        @change=${() => this.change((now, house) => withInUse(now, house, areaId, ids()))}
      ><span class="dot" aria-hidden="true"></span><span>${label}</span></label>`;
    return this.fold("light", t.title, count, () => {
      const things = this.picks(model, [...own, ...others].filter(canLightUp), chosen ?? []);
      return html`<p>${t.text}</p>
        <div role="radiogroup" aria-label=${t.title}>
          ${choice(under === undefined ? t.auto : t.asHouse, !mine, () => null)}
          ${choice(t.choose, mine, () => under ?? automatic(own))}
        </div>
        ${
          mine
            ? this.pickList(things, chosen ?? [], t.none, (id, on) =>
                this.change((now, house) => {
                  const ids = (inUseIds(now, house, areaId) ?? []).filter((other) => other !== id);
                  return withInUse(now, house, areaId, on ? [...ids, id] : ids);
                }),
              )
            : nothing
        }`;
    });
  }

  protected override updated(_changed: PropertyValues): void {
    const { focusOn } = this;
    this.focusOn = null;
    if (focusOn === null) return;
    const within =
      focusOn.id === ""
        ? this.renderRoot
        : Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".thing")).find(
            (thing) => thing.dataset.id === focusOn.id,
          );
    within?.querySelector<HTMLElement>(`.${focusOn.part}`)?.focus({ preventScroll: true });
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, model, areaId } = this;
    if (editor === null || model === undefined || editor.phase === "opening") return nothing;
    const area = areaId === null ? undefined : model.snapshot.areas.get(areaId);
    const t = this.words;
    const titles = messagesFor(this.language).pages.rooms.groups;
    return html`<p>${areaId === null ? t.hintLoose : t.hint}</p>
      ${
        area === undefined
          ? nothing
          : this.nameBox("rooms", area.id, t.nameOfRoom, cleanName(area.name) ?? area.id)
      }
      <div class="groups">${repeat(
        this.lists(model),
        (group) => group.name,
        (group) => html`<section class="group" data-group=${group.name}>
          <h2>${titles[group.name]}</h2>
          ${group.lists.map(
            (list) =>
              html`<div class="list" role="list">${repeat(
                list,
                (item) => item.id,
                (item, index) => this.thing(model, item, index, list.length),
              )}</div>`,
          )}
        </section>`,
      )}</div>
      ${
        areaId === null
          ? nothing
          : [
              this.controls(model, editor, areaId),
              this.extras(model, editor, areaId),
              this.light(model, editor, areaId),
            ]
      }`;
  }
}

if (!customElements.get("snugboard-edit-room"))
  customElements.define("snugboard-edit-room", EditRoom);
