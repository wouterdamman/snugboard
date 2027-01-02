// <snugboard-edit-modules>: the page "Extras" of the gear menu (docs/contracts/3.2-modules.md, section 6): the
// modules on top of Home, and what takes part in the list Now. Everything goes into the draft of the
// editor. Names, ids and states are hostile input and go in as text.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import "../app/shared.ts";
import { stateText } from "../cards/base/state-text.ts";
import { shapeOf } from "../cards/history/periods.ts";
import { modelOf } from "../data/cache.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { listedBy, receiverOf } from "../home/remote-data.ts";
import { cleanName, parseDecimal } from "../home/text.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language } from "../i18n/messages.ts";
import type { ModulesWords } from "../i18n/modules.ts";
import "../modules/arrange.ts";
import { signOf } from "../cards/base/signs.ts";
import { canTakePart, goingOn } from "../modules/going-on.ts";
import { MAX_STATIONS, mediaOptions } from "../modules/media-options.ts";
import {
  MODULES,
  type ModuleName,
  moduleOptions,
  type NowRow,
  OPENS,
  type Opens,
  own,
  rowsOf,
  SIGNS,
  type Sign,
} from "../modules/options.ts";
import { drawSign } from "../modules/signs.ts";
import { MODULE_WORDS } from "../modules/words.ts";
import { choiceStyles } from "./choice-styles.ts";
import type { Editor } from "./editor.ts";
import { foldStyles, renderFold } from "./fold.ts";
import { type Layer, ownRows } from "./layers.ts";
import {
  neverShows,
  oddState,
  sameState,
  statesFor,
  type When,
  whenOf,
  whensFor,
  withMoved,
  withNewRow,
  withOption,
  withoutRow,
  withRow,
  withWhen,
} from "./modules.ts";
import { controlsIn } from "./room.ts";
import "./pick-list.ts";
import { switchStyles } from "../design/row-styles.ts";
import type { Pick } from "./pick-list.ts";
import { pickStyles, renderGrid, renderRows, renderSwitch } from "./picks.ts";

type Row = NowRow & { readonly hidden: boolean };

/** What can stand on Home besides a control (edit/room.ts): what modules/arrange.ts draws in a short form. */
const USED: readonly Item["kind"][] = [
  "climate",
  "media",
  "cover",
  "garage_door",
  "gate",
  "switch",
];
/** The longest name that the format takes. */
const MAX_NAME = 80;

export class EditModules extends LitElement {
  static override properties = {
    // The same object with something else in it: the shell draws only when it changed.
    editor: { attribute: false, hasChanged: () => true },
    home: { attribute: false },
    language: {},
    words: { attribute: false },
    open: { state: true },
    whens: { state: true },
    others: { state: true },
    wrong: { state: true },
    typed: { state: true },
  };

  declare editor: Editor | null;
  declare home: HomeSnapshot | undefined;
  declare language: Language;
  declare words: ModulesWords;
  /** The parts that are open. */
  declare private open: ReadonlySet<string>;
  /** A condition that was chosen and has no number yet, by row. */
  declare private whens: ReadonlyMap<string, When>;
  /** The rows that say the state of something else, which is not chosen yet. */
  declare private others: ReadonlySet<string>;
  /** The row whose number is not one. */
  declare private wrong: string | null;
  /** A typed state that looks like one of the thing, until the person chose one of the two. */
  declare private typed: { key: string; state: string; known: string } | null;

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
    this.open = new Set();
    this.whens = new Map();
    this.others = new Set();
    this.wrong = null;
    this.typed = null;
  }

  static override styles = [
    ...choiceStyles,
    switchStyles,
    pickStyles,
    foldStyles,
    css`
      :host {
        display: block;
        max-width: calc(var(--sb-height-tile-tablet) * 6);
      }
      fieldset {
        margin: var(--sb-space-5) 0 0;
      }
      legend,
      h3 {
        margin: 0 0 var(--sb-space-2);
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-strong);
      }
      h3 {
        margin-top: var(--sb-space-6);
      }
      p {
        margin: var(--sb-space-2) 0 var(--sb-space-3);
      }
      .example {
        margin: 0 0 var(--sb-space-6);
        padding: var(--sb-space-4);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .example h2 {
        margin: 0 0 var(--sb-space-3);
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-strong);
      }
      button {
        cursor: pointer;
      }
      .field {
        display: block;
        margin: var(--sb-space-4) 0 0;
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-strong);
      }
      .field > input {
        position: static;
        display: block;
        box-sizing: border-box;
        width: 100%;
        height: auto;
        min-height: var(--sb-height-control);
        margin: var(--sb-space-1) 0 0;
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-text-secondary);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-weight: var(--sb-font-weight-regular);
        opacity: 1;
        cursor: text;
      }
      [aria-disabled="true"],
      input:disabled + .face {
        color: var(--sb-text-muted);
        cursor: default;
      }
      .warn {
        color: var(--sb-text-primary);
        font-weight: var(--sb-font-weight-strong);
      }
      .acts {
        margin-top: var(--sb-space-5);
      }
      .fold .fold {
        background: var(--sb-surface-page);
      }
    `,
  ];

  private get ready(): boolean {
    return this.editor?.phase === "editing";
  }

  private change(next: (settings: Layer, below: Layer) => Layer): void {
    if (!this.ready) return;
    this.editor?.say(null);
    this.editor?.change(next);
  }

  private fold(
    key: string,
    title: string,
    count: string,
    body: () => TemplateResult,
  ): TemplateResult {
    return renderFold({
      key,
      title,
      count,
      body,
      open: this.open,
      turn: (now) => (this.open = now),
    });
  }

  /** On or off, as a row with a switch. A key comes from the settings: an id has no spaces. */
  private box(
    name: string,
    word: string,
    now: boolean,
    act: (on: boolean) => void,
    note = "",
  ): TemplateResult {
    return html`<fieldset ?disabled=${!this.ready}><div class="rows">${renderSwitch(name.replace(/\s/g, "_"), word, note, now, act)}</div></fieldset>`;
  }

  private radios<T extends string>(
    name: string,
    legend: string,
    options: readonly (readonly [value: T, word: string, picture?: TemplateResult])[],
    now: T,
    pick: (value: T) => void,
  ): TemplateResult {
    const all = options.map(([value, word, picture]) => ({ value, word, picture }));
    return html`<fieldset ?disabled=${!this.ready}>
      <legend>${legend}</legend>
      ${(all[0]?.picture ? renderGrid : renderRows)(name, all, now, (value) => pick(value as T))}
    </fieldset>`;
  }

  private pickOf(model: HomeModel, item: Item): Pick {
    const room = item.roomId === null ? undefined : model.rooms.get(item.roomId);
    const words = firstMessagesFor(this.language);
    return {
      id: item.id,
      name: item.name,
      where: room === undefined ? words.shell.loose : room.name || words.tile.unnamed,
    };
  }

  private picks(
    model: HomeModel,
    items: readonly Item[],
    chosen: readonly string[],
    nothingHere: string,
    act: (id: string, on: boolean) => void,
    /** Only one can be chosen: then the list has no switches. */
    one = false,
  ): TemplateResult {
    const words = this.words;
    const known = new Set(items.map(({ id }) => id));
    const things: readonly Pick[] = [
      ...chosen
        .filter((id) => !known.has(id))
        .map((id) => ({
          id,
          name: model.items.get(id)?.name ?? cleanName(id) ?? "",
          where: model.items.has(id) ? "" : words.row.gone,
        })),
      ...items.map((item) => this.pickOf(model, item)),
    ];
    if (things.length === 0) return html`<p>${nothingHere}</p>`;
    return html`<snugboard-pick-list
      .things=${things}
      .chosen=${chosen}
      ?usable=${this.ready}
      ?switches=${!one}
      search=${words.search}
      unnamed=${firstMessagesFor(this.language).tile.unnamed}
      none=${words.nothingFound}
      .more=${words.more}
      @pick=${(event: CustomEvent<{ id: string; on: boolean }>) =>
        act(event.detail.id, event.detail.on)}
    ></snugboard-pick-list>`;
  }

  /** A list of ids of a module: the greeting uses the first one that reports. */
  private renderSources(
    module: "greeting" | "controls" | "media" | "remote",
    key: "weather" | "items",
    model: HomeModel,
    items: readonly Item[],
    text: string,
    none: string,
  ): TemplateResult {
    const layers = this.bothLayers();
    const listed = [...layers].reverse().map((layer) => own(own(layer, module), key));
    const chosen = ((listed.find(Array.isArray) as unknown[] | undefined) ?? []).filter(
      (id): id is string => typeof id === "string",
    );
    return html`<p>${text}</p>${this.picks(model, items, chosen, none, (id, on) =>
      this.change((settings, below) =>
        withOption(
          settings,
          below,
          module,
          key,
          on ? [...chosen, id] : chosen.filter((other) => other !== id),
        ),
      ),
    )}`;
  }

  /** The sources that somebody calls radio: a pair of a speaker and a text that it reports. */
  private stations(model: HomeModel, speakers: readonly Item[]): TemplateResult {
    const { words } = this;
    const { radio } = mediaOptions(this.bothLayers());
    const keyOf = (entity: string, source: string) => JSON.stringify([entity, source]);
    const chosen = radio.map(({ entity, source }) => keyOf(entity, source));
    const pairs = speakers.reduce<{ entity: string; source: string }[]>(
      (all, { id, entity }) => [
        ...all,
        ...listedBy(entity, "source_list").map((source) => ({ entity: id, source })),
      ],
      [],
    );
    const known = new Set(pairs.map(({ entity, source }) => keyOf(entity, source)));
    const gone = radio.filter(({ entity, source }) => !known.has(keyOf(entity, source)));
    const all = [...gone, ...pairs];
    if (all.length === 0) return html`<p>${words.noRadio}</p>`;
    return html`<p>${words.radio}</p><snugboard-pick-list
      .things=${all.map(({ entity, source }, at) => ({
        id: keyOf(entity, source),
        name: source,
        where:
          at < gone.length
            ? words.row.gone
            : (model.items.get(entity)?.name ?? cleanName(entity) ?? ""),
      }))}
      .chosen=${chosen}
      ?usable=${this.ready}
      switches
      search=${words.search}
      unnamed=${firstMessagesFor(this.language).tile.unnamed}
      none=${words.nothingFound}
      .more=${words.more}
      @pick=${(event: CustomEvent<{ id: string; on: boolean }>) => {
        const { id, on } = event.detail;
        if (on && radio.length >= MAX_STATIONS) {
          this.editor?.say(words.radioFull);
          this.requestUpdate();
          return;
        }
        const added = on ? pairs.filter(({ entity, source }) => keyOf(entity, source) === id) : [];
        const next = [
          ...radio.filter(({ entity, source }) => keyOf(entity, source) !== id),
          ...added,
        ];
        this.change((settings, below) => withOption(settings, below, "media", "radio", next));
      }}
    ></snugboard-pick-list>`;
  }

  private bothLayers(): readonly unknown[] {
    const { below, layer, settings } = this.editor as Editor;
    const mine = own(settings, "modules");
    // The house is the lowest layer: only there `always` counts.
    return layer === "user" ? [own(below, "modules"), mine] : [mine];
  }

  /** Whether a module is on for whoever this layer is about. */
  private isOn(name: ModuleName, key = "on"): boolean {
    return (
      this.bothLayers().reduce<unknown>(
        (below, layer) => own(own(layer, name), key) ?? below,
        false,
      ) === true
    );
  }

  private module(name: ModuleName, body: () => TemplateResult): TemplateResult {
    const words = this.words;
    const { title, text } = words.modules[name];
    const on = this.isOn(name);
    return this.fold(name, title, on ? words.on : words.off, () => {
      const box = this.box(
        `${name}-on`,
        /^(remote|media|energy)$/.test(name) ? words.use : words.show,
        on,
        (value) => this.change((settings, below) => withOption(settings, below, name, "on", value)),
      );
      return html`<p>${text}</p>${box}${on ? body() : nothing}`;
    });
  }

  private renderWhen(row: Row, item: Item): TemplateResult {
    const t = this.words.row;
    const stored = whenOf(row);
    const fits = whensFor(item);
    const now = this.whens.get(row.key) ?? (stored === "auto" ? (fits[0] ?? "auto") : stored);
    const options = fits.includes(now) ? fits : [...fits, now];
    const pick = (when: When) => {
      this.wrong = null;
      this.typed = null;
      this.whens = new Map([...Array.from(this.whens), [row.key, when] as const]);
      // A number has to be typed first. States are ticked one by one: none is never.
      const value = when === "is" || when === "isNot" ? (row.is ?? row.isNot ?? []) : undefined;
      this.change((settings) => withWhen(settings, row.key, when, value));
    };
    return html`${this.radios(
      `when-${row.key}`,
      t.when,
      options.map((value) => [value, t.whens[value]] as const),
      now,
      pick,
    )}
    ${now === "is" || now === "isNot" ? this.renderStates(row, item, now) : nothing}
    ${now === "above" || now === "below" ? this.number(row, now) : nothing}
    <div role="status">${neverShows(row, item) ? html`<p class="warn">${t.never}</p>` : nothing}</div>`;
  }

  private renderStates(row: Row, item: Item, when: "is" | "isNot"): TemplateResult {
    const t = this.words.row;
    const ticked = row[when] ?? [];
    const store = (next: readonly string[]) =>
      this.change((settings) => withWhen(settings, row.key, when, next));
    const tick = (state: string) => {
      this.typed = null;
      if (!ticked.includes(state)) store([...ticked, state]);
    };
    const add = (from: HTMLElement) => {
      const input = from.parentElement?.querySelector("input");
      const state = input?.value.trim() ?? "";
      if (!this.ready || state === "") return;
      if (input) input.value = "";
      const known = oddState(item, state)?.known ?? null;
      // It would never match: first offer what Home Assistant writes.
      if (known !== null) this.typed = { key: row.key, state, known };
      else tick(state);
    };
    const typed = this.typed?.key === row.key ? this.typed : null;
    const odd = ticked
      .map((state) => ({ state, how: oddState(item, state) }))
      .filter(({ how }) => how !== null);
    const now = item.report === "live" ? (item.entity.state?.value ?? "") : "";
    // Our word next to the state itself, when it says more than the same word with a capital.
    const word = (state: string) => {
      const { entity } = item;
      if (entity.state === null) return null;
      const at = { ...item, entity: { ...entity, state: { ...entity.state, value: state } } };
      // What a thermostat does is not its state.
      const going = entity.domain === "climate" ? null : goingOn(at);
      const text =
        going === null ? stateText(at, this.language) : MODULE_WORDS[this.language].going[going];
      return text === "" || sameState(text, state) ? null : text;
    };
    return html`<fieldset ?disabled=${!this.ready}>
      <legend>${t.exact}</legend>
      <div class="rows">${statesFor(item, ticked).map((state, at) =>
        renderSwitch(
          `state-${at}-${row.key.replace(/\s/g, "_")}`,
          state,
          word(state) ?? "",
          ticked.includes(state),
          (on) => store(on ? [...ticked, state] : ticked.filter((other) => other !== state)),
        ),
      )}</div>
      <div>
        <label class="field">${t.other}<input
          type="text"
          name="other"
          maxlength=${MAX_NAME}
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
        ></label>
        <div class="choices acts"><button
          type="button"
          class="add"
          @click=${(event: Event) =>
            add((event.currentTarget as HTMLElement).parentElement as HTMLElement)}
        >${t.add}</button></div>
      </div>
      <div role="status">${
        typed === null
          ? nothing
          : html`<p class="warn" dir="auto">${t.writes(typed.known, typed.state)}</p>
          <div class="choices acts">
            <button type="button" class="known" @click=${() => tick(typed.known)}>${t.useKnown(typed.known)}</button>
            <button type="button" class="typed" @click=${() => tick(typed.state)}>${t.useTyped(typed.state)}</button>
          </div>`
      }${odd.map(
        ({ state, how }) =>
          html`<p class="warn odd" dir="auto">${
            how?.known != null ? t.writes(how.known, state) : t.onlyExact(state, now)
          }</p>`,
      )}</div>
    </fieldset>`;
  }

  private number(row: Row, when: "above" | "below"): TemplateResult {
    const t = this.words.row;
    const bad = this.wrong === row.key;
    return html`<label class="field">${t.number}<input
        type="text"
        name="number"
        inputmode="decimal"
        autocomplete="off"
        aria-invalid=${bad ? "true" : "false"}
        ?disabled=${!this.ready}
        .value=${row[when] === undefined ? "" : String(row[when])}
        @change=${(event: Event) => {
          const typed = (event.target as HTMLInputElement).value.trim().replace(",", ".");
          const value = typed === "" ? null : parseDecimal(typed);
          this.wrong = typed !== "" && value === null ? row.key : null;
          if (this.wrong === null)
            this.change((settings) => withWhen(settings, row.key, when, value ?? undefined));
        }}
      ></label>
      <div role="alert">${bad ? html`<p class="warn">${t.wrongNumber}</p>` : nothing}</div>`;
  }

  private says(model: HomeModel, row: Row): TemplateResult {
    const t = this.words.row;
    const other = row.textFrom !== undefined || this.others.has(row.key);
    const all = Array.from(model.items.values()).filter(({ entity }) => entity.state !== null);
    return html`${this.radios(
      `says-${row.key}`,
      t.says,
      [
        ["own", t.saysOwn],
        ["other", t.saysOther],
      ] as const,
      other ? "other" : "own",
      (value) => {
        const next = new Set(this.others);
        if (value === "other") next.add(row.key);
        else next.delete(row.key);
        this.others = next;
        if (value === "own")
          this.change((settings) => withRow(settings, row.key, { text_from: undefined }));
      },
    )}
    ${
      other
        ? this.picks(
            model,
            all,
            row.textFrom === undefined ? [] : [row.textFrom],
            this.words.noThings,
            (id, on) =>
              this.change((settings) =>
                withRow(settings, row.key, { text_from: on ? id : undefined }),
              ),
            true,
          )
        : nothing
    }`;
  }

  private tap(row: Row, item: Item): TemplateResult {
    const t = this.words.row;
    const possible = OPENS.filter(
      (name) =>
        name === row.open ||
        ((name !== "room" || item.roomId !== null) &&
          (name !== "details" || shapeOf(item) !== null)),
    );
    return this.radios<Opens | "nothing">(
      `tap-${row.key}`,
      t.tap,
      (["nothing", ...possible] as const).map((name) => [name, t.taps[name]] as const),
      row.open ?? "nothing",
      (value) =>
        this.change((settings) =>
          withRow(settings, row.key, { open: value === "nothing" ? undefined : value }),
        ),
    );
  }

  private sign(row: Row, item: Item): TemplateResult {
    const t = this.words.row;
    return this.radios<Sign | "byItself">(
      `sign-${row.key}`,
      t.sign,
      (["byItself", ...SIGNS] as const).map(
        (name) =>
          [
            name,
            t.signs[name],
            html`<span class="letters" aria-hidden="true">${drawSign(name === "byItself" ? signOf(item) : name)}</span>`,
          ] as const,
      ),
      row.icon ?? "byItself",
      (value) =>
        this.change((settings) =>
          withRow(settings, row.key, { icon: value === "byItself" ? undefined : value }),
        ),
    );
  }

  private rowBody(model: HomeModel, row: Row, keys: readonly string[]): TemplateResult {
    const t = this.words.row;
    const editor = this.editor as Editor;
    const item = model.items.get(row.entity);
    const button = (name: string, word: string, act: (() => void) | null) => html`<button
      type="button"
      class=${name}
      aria-disabled=${act === null || !this.ready ? "true" : nothing}
      @click=${() => {
        if (this.ready) act?.();
      }}
    >${word}</button>`;
    // A row that comes from the house: a person can only hide it.
    if (own(own(ownRows(editor.settings), row.key), "entity") === undefined)
      return row.always
        ? html`<p>${t.alwaysHere}</p>`
        : html`<p>${t.ofHouse}</p>${this.box(`hide-${row.key}`, t.hide, row.hidden, (on) =>
            this.change((settings) =>
              withRow(settings, row.key, { hidden: on ? true : undefined }),
            ),
          )}`;
    const at = keys.indexOf(row.key);
    const move = (by: 1 | -1) => () =>
      this.change((settings) => withMoved(settings, keys, row.key, by));
    return html`${
      item === undefined
        ? html`<p>${t.gone}</p>`
        : html`${this.renderWhen(row, item)}
          <label class="field">${t.name}<input
            type="text"
            name="title"
            maxlength=${MAX_NAME}
            autocomplete="off"
            ?disabled=${!this.ready}
            .value=${row.title ?? ""}
            @change=${(event: Event) => {
              const title = (event.target as HTMLInputElement).value.trim();
              this.change((settings) =>
                withRow(settings, row.key, { title: title === "" ? undefined : title }),
              );
            }}
          ></label>
          <p>${t.nameNote}</p>
          ${this.sign(row, item)}
          ${this.says(model, row)}
          ${this.tap(row, item)}
          ${
            editor.layer === "house"
              ? this.box(
                  `always-${row.key}`,
                  t.always,
                  row.always,
                  (on) =>
                    this.change((settings) =>
                      withRow(settings, row.key, { always: on ? true : undefined }),
                    ),
                  t.alwaysNote,
                )
              : nothing
          }`
    }
    <div class="choices acts">
      ${button("earlier", t.earlier, at > 0 ? move(-1) : null)}
      ${button("later", t.later, at < keys.length - 1 ? move(1) : null)}
      ${button("remove", t.remove, () => {
        this.change((settings) => withoutRow(settings, row.key));
        editor.say(t.nowGone(row.title ?? item?.name ?? cleanName(row.entity) ?? ""));
        void this.updateComplete.then(() =>
          this.renderRoot.querySelector<HTMLElement>("#rows")?.focus(),
        );
      })}
    </div>`;
  }

  private now(model: HomeModel): TemplateResult {
    const words = this.words;
    const { unnamed } = firstMessagesFor(this.language).tile;
    const rows = rowsOf(this.bothLayers());
    const keys = rows.map(({ key }) => key);
    const mine = ownRows((this.editor as Editor).settings);
    const isMine = ({ key }: Row) => own(own(mine, key), "entity") !== undefined;
    const lamps = this.isOn("now", "lamps");
    return html`${this.box("lamps", words.lamps, lamps, (value) =>
      this.change((settings, below) => withOption(settings, below, "now", "lamps", value)),
    )}
      <h3 id="rows" tabindex="-1">${words.rows}</h3>
      ${rows.length === 0 ? html`<p>${words.nothingNow}</p>` : nothing}
      ${repeat(
        rows,
        ({ key }) => key,
        (row) =>
          this.fold(
            `row ${row.key}`,
            cleanName(row.title) ??
              model.items.get(row.entity)?.name ??
              cleanName(row.entity) ??
              unnamed,
            row.hidden ? words.row.hidden : "",
            () => this.rowBody(model, row, keys),
          ),
      )}
      <h3>${words.things}</h3>
      <p>${words.thingsText}</p>
      ${this.picks(
        model,
        Array.from(model.items.values()).filter(canTakePart),
        Array.from(new Set(rows.filter((row) => !row.hidden).map(({ entity }) => entity))),
        words.noThings,
        (id, on) => {
          const item = model.items.get(id);
          const of = rows.filter(({ entity }) => entity === id);
          this.change((settings) => {
            // Back from hidden, else a new row.
            if (on && of.length > 0)
              return of.reduce(
                (next, { key }) => withRow(next, key, { hidden: undefined }),
                settings,
              );
            if (on) return item === undefined ? settings : withNewRow(settings, keys, item);
            return of.reduce(
              (next, row) =>
                isMine(row)
                  ? withoutRow(next, row.key)
                  : row.always
                    ? next
                    : withRow(next, row.key, { hidden: true }),
              settings,
            );
          });
          if (on && of.length === 0 && item !== undefined)
            this.editor?.say(words.row.nowThere(item.name));
        },
      )}`;
  }

  /** What Home shows of it, with everything that was chosen just now. It leads nowhere. */
  private example(editor: Editor, home: HomeSnapshot): TemplateResult {
    const shown = Object.values(moduleOptions(this.bothLayers()));
    return html`<section class="example" aria-labelledby="example">
      <h2 id="example">${this.words.example}</h2>
      ${
        shown.every((part) => part === null)
          ? html`<p>${this.words.nothingNow}</p>`
          : html`<snugboard-arrange .input=${{
              home: editor.preview(home),
              source: editor.source,
              language: this.language,
              go: null,
            }}></snugboard-arrange>`
      }
    </section>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, home, words } = this;
    if (editor === null || home === undefined || home.freshness === "loading") return nothing;
    // While it reads there is nothing to show: it would say that everything is off.
    if (editor.phase === "opening") return nothing;
    const model = modelOf(home);
    const items = Array.from(model.items.values());
    const bodies: Readonly<Record<ModuleName, () => TemplateResult>> = {
      greeting: () =>
        this.renderSources(
          "greeting",
          "weather",
          model,
          items.filter(({ entity }) => entity.domain === "weather"),
          words.weather,
          words.noWeather,
        ),
      now: () => this.now(model),
      controls: () =>
        html`${this.box("all-lamps", words.allLamps, this.isOn("controls", "lamps"), (value) =>
          this.change((settings, below) => withOption(settings, below, "controls", "lamps", value)),
        )}${this.renderSources(
          "controls",
          "items",
          model,
          [
            ...USED.reduce<Item[]>(
              (found, kind) => [
                ...found,
                ...items.filter(
                  (item) =>
                    item.kind === kind &&
                    !item.entity.hidden &&
                    item.entity.category === null &&
                    item.entity.domain !== "binary_sensor",
                ),
              ],
              [],
            ),
            ...controlsIn(model),
          ],
          words.controls,
          words.noControls,
        )}`,
      media: () => {
        const players = items.filter(
          ({ entity, kind }) => kind === "media" && !entity.hidden && entity.category === null,
        );
        return html`${this.renderSources("media", "items", model, players, words.media, words.noMedia)}${this.stations(
          model,
          players.filter(({ entity }) => entity.state?.attributes.get("device_class") !== "tv"),
        )}`;
      },
      energy: () => {
        // A file of its own: most people open this page for something else.
        void import("./energy-part.ts").catch(() => undefined);
        return html`<snugboard-edit-energy
          .home=${home}
          .source=${editor.source}
          .layers=${this.bothLayers()}
          .words=${words}
          .store=${(key: string, value: unknown) =>
            this.change((settings, below) => withOption(settings, below, "energy", key, value))}
          language=${this.language}
          ?usable=${this.ready}
        ></snugboard-edit-energy>`;
      },
      remote: () =>
        this.renderSources(
          "remote",
          "items",
          model,
          items.filter(({ entity }) => receiverOf(entity, home.entities) !== null),
          words.remote,
          words.noRemote,
        ),
    };
    return html`<p>${words.intro}</p>${this.example(editor, home)}
      ${MODULES.map((name) => this.module(name, bodies[name]))}`;
  }
}

if (!customElements.get("snugboard-edit-modules"))
  customElements.define("snugboard-edit-modules", EditModules);
