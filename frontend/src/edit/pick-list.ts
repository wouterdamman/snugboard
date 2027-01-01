// <snugboard-pick-list>: choose things of the house out of many, with ordinary check boxes and a box to
// search by name (contract 2.5b). It holds nothing: the page gives what is chosen and hears `pick`. Names
// and ids are hostile input and go in as text.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { nameStyles, renderName } from "../cards/base/text.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { switchStyles } from "./switch-styles.ts";

export interface Pick {
  readonly id: string;
  readonly name: string;
  /** Its room, or that it is gone. */
  readonly where: string;
}

/** So many things show without searching. A long list says nothing, and a slow tablet has to draw it. */
export const SHOWN = 12;
/** So many answers of a search. */
const FOUND = 30;

export class PickList extends LitElement {
  static override properties = {
    things: { attribute: false },
    chosen: { attribute: false },
    usable: { type: Boolean },
    switches: { type: Boolean },
    search: {},
    unnamed: {},
    none: {},
    more: { attribute: false },
    typed: { state: true },
  };

  declare things: readonly Pick[];
  declare chosen: readonly string[];
  declare usable: boolean;
  /** Each row has a switch at its end in place of a box: in the setup, as the rooms have. */
  declare switches: boolean;
  /** The label of the search box, the word for a thing without a name, and for no result. */
  declare search: string;
  declare unnamed: string;
  declare none: string;
  declare more: (count: number) => string;
  declare private typed: string;
  /** What was chosen when the list was opened comes first. A thing keeps its place after a press. */
  private first: ReadonlySet<string> | null = null;

  constructor() {
    super();
    this.things = [];
    this.chosen = [];
    this.usable = false;
    this.switches = false;
    this.search = "";
    this.unnamed = "";
    this.none = "";
    this.more = String;
    this.typed = "";
  }

  static override styles = [
    baseStyles,
    focusStyles,
    nameStyles,
    switchStyles,
    css`
      .search {
        display: block;
        margin: 0 0 var(--sb-space-3);
        font-size: var(--sb-font-size-body);
      }
      input[type="search"] {
        display: block;
        box-sizing: border-box;
        width: 100%;
        min-height: var(--sb-height-control);
        margin: var(--sb-space-1) 0 0;
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-text-secondary);
        border-radius: var(--sb-radius-control);
        font: inherit;
      }
      .list {
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .row {
        position: relative;
        display: flex;
        align-items: center;
        min-height: var(--sb-height-row);
        padding: var(--sb-space-2) var(--sb-space-4);
        font-size: var(--sb-font-size-body);
      }
      .list > * + * {
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
      /* The real input lies over its row, so a finger, a keyboard and a screen reader all find it. */
      input[type="checkbox"] {
        position: absolute;
        z-index: 1;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        opacity: 0;
        cursor: pointer;
      }
      .box {
        flex: none;
        box-sizing: border-box;
        width: var(--sb-space-6);
        height: var(--sb-space-6);
        margin-right: var(--sb-space-4);
        border: var(--sb-line-strong) solid var(--sb-text-secondary);
        border-radius: var(--sb-space-1);
      }
      input:checked + .box {
        border-color: var(--sb-accent);
        background: var(--sb-accent);
      }
      input:checked + .box::after {
        content: "";
        display: block;
        width: var(--sb-space-1);
        height: var(--sb-space-3);
        margin: 0 auto;
        border: solid var(--sb-on-accent);
        border-width: 0 var(--sb-line-strong) var(--sb-line-strong) 0;
        transform: rotate(45deg);
      }
      input:focus + .box {
        outline: var(--sb-line-ring-width) solid var(--sb-focus);
        outline-offset: var(--sb-line-ring-offset);
      }
      input:focus:not(:focus-visible) + .box {
        outline: none;
      }
      .switch {
        order: 1;
        margin-left: var(--sb-space-4);
      }
      input:focus + .switch {
        outline: var(--sb-line-ring-width) solid var(--sb-focus);
        outline-offset: var(--sb-line-ring-offset);
      }
      input:focus:not(:focus-visible) + .switch {
        outline: none;
      }
      .text {
        flex: 1 1 0;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .where {
        display: block;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
      }
      p {
        margin: var(--sb-space-3) 0 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-body);
      }
    `,
  ];

  protected override willUpdate(_changed: PropertyValues): void {
    if (this.usable) this.first ??= new Set(this.chosen);
  }

  /** What is on the screen now, and how many are not. */
  private shown(): { readonly things: readonly Pick[]; readonly more: number } {
    const words = this.typed.trim().toLowerCase();
    if (words !== "") {
      const found = this.things.filter(({ name, where }) =>
        `${name} ${where}`.toLowerCase().includes(words),
      );
      return { things: found.slice(0, FOUND), more: Math.max(0, found.length - FOUND) };
    }
    const isFirst = ({ id }: Pick) => this.first?.has(id) === true;
    const first = this.things.filter(isFirst);
    const all = [...first, ...this.things.filter((thing) => !isFirst(thing))];
    const count = Math.max(SHOWN, first.length);
    // Something that was found with the search and chosen stays in sight.
    const later = all.slice(count).filter(({ id }) => this.chosen.includes(id));
    const things = [...all.slice(0, count), ...later];
    return { things, more: all.length - things.length };
  }

  private pick(event: Event, id: string): void {
    const box = event.target as HTMLInputElement;
    const on = box.checked;
    // The page decides: what is not taken over does not look chosen.
    box.checked = this.chosen.includes(id);
    if (!this.usable) return;
    this.dispatchEvent(new CustomEvent("pick", { detail: { id, on } }));
  }

  protected override render(): TemplateResult {
    const { things, more } = this.shown();
    return html`${
      this.things.length > SHOWN
        ? html`<label class="search">${this.search}<input
              type="search"
              autocomplete="off"
              .value=${this.typed}
              @input=${(event: Event) => {
                this.typed = (event.target as HTMLInputElement).value;
              }}
            ></label>`
        : nothing
    }
      <div class="list" role="list">${repeat(
        things,
        ({ id }) => id,
        ({ id, name, where }) => html`<div role="listitem"><label class="row" data-id=${id}>
          <input
            type="checkbox"
            role=${this.switches ? "switch" : nothing}
            .checked=${this.chosen.includes(id)}
            aria-disabled=${this.usable ? nothing : "true"}
            @change=${(event: Event) => this.pick(event, id)}
          >
          <span class=${this.switches ? "switch" : "box"} aria-hidden="true"></span>
          <span class="text">${renderName(name, this.unnamed)}<span class="where">${where}</span></span>
        </label></div>`,
      )}</div>
      <p role="status">${things.length === 0 ? this.none : more > 0 ? this.more(more) : nothing}</p>`;
  }
}

if (!customElements.get("snugboard-pick-list"))
  customElements.define("snugboard-pick-list", PickList);
