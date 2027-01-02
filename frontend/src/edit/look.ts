// <snugboard-edit-look>: the gear menu (contract 2.3b). It stands in the place of the home page and
// shows how the dashboard looks and what makes it easier to read. Every choice goes into the draft of the
// editor and shows at once, on the whole page. Only the type of this screen is kept at once: it
// belongs to the device and not to a person.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import "../app/shared.ts";
import { modelOf } from "../data/cache.ts";
import { showNames } from "../design/fonts.ts";
import { ACCENTS, accentColors, FONTS } from "../design/look.ts";
import { THEME_NAMES, type ThemeName } from "../design/tokens.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { type EditWords, editWords } from "../i18n/edit.ts";
import { LANGUAGES } from "../i18n/first.ts";
import type { Language } from "../i18n/messages.ts";
import "../layout/grid.ts";
import { PICTURE_PARTS, PICTURES, SCHEMES, type Scheme } from "../design/schemes.ts";
import { SCREEN_CHOICES, type ScreenChoice } from "../layout/screen.ts";
import type { ScreenController } from "../layout/screen-controller.ts";
import { choiceStyles } from "./choice-styles.ts";
import "./color-picker.ts";
import { type Editor, SETUP_DONE } from "./editor.ts";
import { type Layer, withSetting } from "./layers.ts";
import { type Option, pickStyles, renderGrid, renderRows, renderSwitch } from "./picks.ts";
import "./still-tile.ts";
import { switchStyles } from "../design/row-styles.ts";

const [SMALLEST, LARGEST, STEP] = [80, 200, 10];
/** So many rooms show how it will look. */
const EXAMPLES = 2;

/** The sizes of text to choose from, in percent. Another one that somebody stored is one more choice. */
const SIZES = [85, 100, 120, 150, 200];

/** A background as a small picture. Its colours are set after the draw: they are of that theme, not of the page. */
const mini = (...papers: readonly [theme: ThemeName, accent: string][]) =>
  html`<span class="mini" aria-hidden="true">${papers.map(
    ([theme, accent]) => html`<span class="paper" data-theme=${theme} data-accent=${accent}>
      <i></i>${papers.length === 1 ? html`<i></i>` : nothing}
    </span>`,
  )}</span>`;

export class EditLook extends LitElement {
  static override properties = {
    // The same object with something else in it: the shell draws only when it changed.
    editor: { attribute: false, hasChanged: () => true },
    home: { attribute: false },
    device: { attribute: false, hasChanged: () => true },
    language: {},
  };

  declare editor: Editor | null;
  declare home: HomeSnapshot | undefined;
  declare device: ScreenController | undefined;
  declare language: Language;

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
  }

  override connectedCallback(): void {
    super.connectedCallback();
    showNames();
    // A file of its own: it comes right after this page.
    void import("./rest-part.ts").catch(() => undefined);
    this.resized?.observe(this);
  }

  override disconnectedCallback(): void {
    this.resized?.disconnect();
    super.disconnectedCallback();
  }

  /** Another width, or another size of text: then the pictures are counted again. */
  private readonly resized =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(() => this.requestUpdate())
      : undefined;

  static override styles = [
    ...choiceStyles,
    switchStyles,
    pickStyles,
    css`
      /* Each font writes its own name. */
      [data-value="standard"] {
        font-family: var(--sb-font-standard, var(--sb-font-family));
      }
      [data-value="legible"] {
        font-family: "Snugboard legible name", var(--sb-font-family);
      }
      [data-value="round"] {
        font-family: "Snugboard round name", var(--sb-font-family);
      }
      :host {
        max-width: calc(var(--sb-height-tile-tablet) * 6);
      }
      button {
        cursor: pointer;
      }
      [aria-disabled="true"] {
        color: var(--sb-text-muted);
        cursor: default;
      }
      .size {
        padding: 0 var(--sb-space-3);
        background: none;
        font-weight: var(--sb-font-weight-strong);
      }
      .step {
        justify-content: center;
        min-width: var(--sb-height-control);
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
      }
      .examples {
        margin-top: var(--sb-space-4);
      }
      .steps,
      .more {
        margin-top: var(--sb-space-3);
      }
    `,
  ];

  protected get ready(): boolean {
    return this.editor?.phase === "editing";
  }

  /** What the settings say about a key now, the layer below included. */
  protected value(key: string): unknown {
    const { editor } = this;
    return editor?.settings[key] ?? editor?.below[key];
  }

  /** Puts a choice in the draft. What the layer below says anyway is not stored. */
  protected set(key: string, value: string | number | boolean, normal: unknown): void {
    if (!this.ready) return;
    this.editor?.say(null);
    this.editor?.change((settings, below) => withSetting(settings, below, key, value, normal));
  }

  /** A group of choices with its title. */
  protected group(legend: string, body: unknown, note = ""): TemplateResult {
    return html`<fieldset ?disabled=${!this.ready}>
      <legend>${legend}</legend>
      ${note === "" ? nothing : html`<p>${note}</p>`}${body}
    </fieldset>`;
  }

  private useScheme(scheme: Scheme): void {
    this.set("theme", scheme.theme, "device");
    this.set("accent", scheme.accent, "theme");
  }

  private schemes(t: EditWords["look"], theme: string, accent: string): TemplateResult {
    const now = SCHEMES.find((one) => one.theme === theme && one.accent === accent);
    return this.group(
      t.schemes,
      renderGrid(
        "scheme",
        SCHEMES.map((one) => ({
          value: one.id,
          word: t.scheme[one.id],
          picture: mini([one.theme, one.accent]),
        })),
        now?.id ?? "",
        (value) => {
          const scheme = SCHEMES.find(({ id }) => id === value);
          if (scheme !== undefined) this.useScheme(scheme);
        },
      ),
    );
  }

  private accent(t: EditWords["look"], accent: string): TemplateResult {
    const own = accent !== "theme";
    const rows = renderRows(
      "accent",
      [
        { value: "theme", word: t.accentOfTheme },
        { value: "own", word: t.accentOwn },
      ],
      own ? "own" : "theme",
      (value) =>
        this.set("accent", value === "own" ? PICTURES[this.themeNow()][0] : "theme", "theme"),
    );
    // What a choice brings along stands under it, so nothing under a finger moves.
    return this.group(
      t.accent,
      own
        ? html`${rows}<snugboard-color-picker
            class="more"
            .color=${accent}
            .theme=${this.themeNow()}
            .t=${t}
            ?disabled=${!this.ready}
            @pick=${({ detail }: CustomEvent<string>) => this.set("accent", detail, "theme")}
          ></snugboard-color-picker>`
        : rows,
    );
  }

  /** The background that is on the screen, also when the device decides it. */
  private themeNow(): ThemeName {
    const { host } = this.getRootNode() as ShadowRoot;
    return THEME_NAMES.find((name) => name === host.getAttribute("data-theme")) ?? "black";
  }

  private get percent(): number {
    const now = this.value("text_scale");
    return typeof now === "number" ? now : 100;
  }

  /** "Aa" in each size, whatever size the page has now. */
  protected sizes(t: EditWords["look"]): TemplateResult {
    const now = this.percent;
    const all = SIZES.includes(now) ? SIZES : [...SIZES, now].sort((a, b) => a - b);
    return renderGrid(
      "text_scale",
      all.map((size) => ({
        value: `${size}`,
        word: t.sizes[SIZES.indexOf(size)] ?? t.percent(size),
        picture: html`<span class="letters" aria-hidden="true">Aa</span>`,
      })),
      `${now}`,
      (value) => this.set("text_scale", Number(value), 100),
    );
  }

  /** The same in small steps, on tens, for who wants something in between. */
  private size(t: EditWords["look"]): TemplateResult {
    const now = this.percent;
    const button = (name: string, label: string, sign: string, to: number) => {
      const stop = to < SMALLEST || to > LARGEST;
      return html`<button
        type="button"
        class="step ${name}"
        aria-label=${label}
        aria-disabled=${stop || !this.ready ? "true" : nothing}
        @click=${() => {
          if (!stop) this.set("text_scale", to, 100);
        }}
      >${sign}</button>`;
    };
    return this.group(
      t.text,
      html`${this.sizes(t)}
      <div class="choices steps">
        ${button("smaller", t.smaller, "\u2212", Math.ceil(now / STEP) * STEP - STEP)}
        <span class="face size" role="status">${t.percent(now)}</span>
        ${button("larger", t.larger, "+", Math.floor(now / STEP) * STEP + STEP)}
      </div>`,
    );
  }

  protected fonts(t: EditWords["look"]): TemplateResult {
    return this.group(
      t.font,
      renderGrid(
        "font",
        (["standard", ...FONTS] as const).map((name) => ({
          value: name,
          word: t.fonts[name],
          picture: html`<span class="letters" aria-hidden="true">Aa</span>`,
        })),
        String(this.value("font") ?? "standard"),
        (value) => this.set("font", value, "standard"),
      ),
    );
  }

  protected easier(t: EditWords["look"]): TemplateResult {
    return this.group(
      t.easier,
      html`<div class="rows">${(["high_contrast", "extra_labels", "reduce_motion"] as const).map(
        (key) =>
          renderSwitch(key, t.wishes[key], t.wishNotes[key], this.value(key) === true, (on) =>
            this.set(key, on, false),
          ),
      )}</div>`,
    );
  }

  private languages(t: EditWords["look"]): TemplateResult {
    return this.group(
      t.language,
      renderRows(
        "language",
        (["home_assistant", ...LANGUAGES] as const).map((value) => ({
          value,
          word: t.languages[value],
        })),
        String(this.value("language") ?? "home_assistant"),
        (value) => this.set("language", value, "home_assistant"),
      ),
    );
  }

  protected themes(t: EditWords["look"]): TemplateResult {
    const options: Option[] = THEME_NAMES.map((name) => ({
      value: name,
      word: t.themes[name],
      picture: mini([name, "theme"]),
    }));
    const device = {
      value: "device",
      word: t.themes.device,
      picture: mini(["white", "theme"], ["black", "theme"]),
    };
    return this.group(
      t.theme,
      renderGrid("theme", [device, ...options], String(this.value("theme") ?? "device"), (value) =>
        this.set("theme", value, "device"),
      ),
    );
  }

  /** The way to another page of the editor. A draft would be lost, so that is kept first. */
  private way(
    name: string,
    legend: string,
    note: string,
    word: string,
    act: () => void,
  ): TemplateResult {
    const stop = !this.ready || this.editor?.dirty === true;
    return html`<fieldset>
      <legend>${legend}</legend>
      <p>${note}</p>
      <button
        type="button"
        class=${name}
        aria-disabled=${stop ? "true" : nothing}
        @click=${() => {
          if (!stop) act();
        }}
      >${word}</button>
    </fieldset>`;
  }

  private reset(t: EditWords["look"], layer: "house" | "user"): TemplateResult {
    const { [SETUP_DONE]: done, ...rest } = this.editor?.settings ?? {};
    const empty = Object.keys(rest).length === 0;
    return html`<fieldset>
      <legend>${t.reset}</legend>
      <p>${t.resetNote[layer]}</p>
      <button
        type="button"
        class="reset"
        aria-disabled=${empty || !this.ready ? "true" : nothing}
        @click=${() => {
          if (empty || !this.ready) return;
          this.editor?.change((): Layer => (done === undefined ? {} : { [SETUP_DONE]: done }));
          this.editor?.say(t.resetDone);
        }}
      >${t.resetDo[layer]}</button>
    </fieldset>`;
  }

  protected override updated(_changed: PropertyValues): void {
    // Each picture has the colours of its own background, whatever the page has.
    for (const paper of Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".paper"))) {
      const { theme, accent = "theme" } = paper.dataset;
      const name = THEME_NAMES.find((one) => one === theme) ?? "black";
      const paint = (names: readonly string[], values: readonly string[]) => {
        names.forEach((part, index) => {
          paper.style.setProperty(`--sb-${part}`, values[index] ?? "");
        });
      };
      paint(PICTURE_PARTS, PICTURES[name]);
      if (accent !== "theme") paint(ACCENTS, accentColors(name, accent));
    }
    for (const label of Array.from(
      this.renderRoot.querySelectorAll<HTMLElement>(".text_scale > label"),
    ))
      label.style.setProperty("--times", `${Number(label.dataset.value) / 100}`);
    // All on one line, else three, else one: the first where every word fits.
    for (const grid of Array.from(
      this.renderRoot.querySelectorAll<HTMLElement>(".grid.font, .grid.text_scale"),
    )) {
      const faces = Array.from(grid.querySelectorAll(".face"));
      for (const columns of [faces.length, 3, 1]) {
        grid.style.setProperty("--columns", `${columns}`);
        if (faces.every((face) => face.scrollWidth <= face.clientWidth)) break;
      }
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, home, device, language } = this;
    if (editor === null) return nothing;
    const t = editWords(language).look;
    const theme = String(this.value("theme") ?? "device");
    const accent = String(this.value("accent") ?? "theme");
    const shown = home === undefined ? undefined : editor.preview(home);
    const rooms =
      shown === undefined || shown.freshness === "loading"
        ? []
        : modelOf(shown).floors.reduce<string[]>((all, floor) => all.concat(floor.roomIds), []);
    // On top while nothing of it is on: else nobody finds what Home can be (decision 0056).
    const extras = this.way("modules", t.modules, t.modulesNote, t.modulesDo, () =>
      editor.visit("modules"),
    );
    return html`<p>${t.hint}</p>
      <snugboard-grid class="examples">${rooms.slice(0, EXAMPLES).map(
        (id) => html`<snugboard-still-tile
          .home=${shown}
          area-id=${id}
          language=${language}
          ?compact=${device?.screen === "phone"}
        ></snugboard-still-tile>`,
      )}</snugboard-grid>
      ${shown?.settings?.modules ? nothing : extras}
      ${this.schemes(t, theme, accent)}
      ${this.themes(t)}
      ${this.accent(t, accent)}
      ${this.size(t)}
      ${this.fonts(t)}
      ${this.easier(t)}
      ${this.languages(t)}
      ${this.group(
        t.screen,
        renderRows(
          "screen",
          SCREEN_CHOICES.map((value) => ({ value, word: t.screens[value] })),
          device?.choice ?? "auto",
          (value) => {
            device?.setChoice(value as ScreenChoice);
            editor.say(t.screenKept);
          },
        ),
        t.screenNote,
      )}
      <snugboard-edit-rest .editor=${editor} .home=${home} language=${language}></snugboard-edit-rest>
      ${shown?.settings?.modules ? extras : nothing}
      ${this.way("questions", t.questions, t.questionsNote, t.questionsDo, () => {
        editor.setup(editor.mayEditHouse ? "all" : "user");
        void editor.open();
      })}
      ${this.way("files", t.files, t.filesNote, t.filesDo, () => editor.visit("file"))}
      ${this.reset(t, editor.layer === "house" ? "house" : "user")}`;
  }
}

if (!customElements.get("snugboard-edit-look")) {
  customElements.define("snugboard-edit-look", EditLook);
}
