// <snugboard-edit-look>: the gear menu (contract 2.3b). It stands in the place of the home page and
// shows how the dashboard looks and what makes it easier to read. Every choice goes into the draft of the
// editor and shows at once, on the whole page. Only the type of this screen is kept at once: it
// belongs to the device and not to a person.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { modelOf } from "../data/cache.ts";
import { colors } from "../design/colors.ts";
import { ACCENTS, accentColors } from "../design/look.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import { THEME_NAMES } from "../design/tokens.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { type EditWords, editWords } from "../i18n/edit.ts";
import type { Language } from "../i18n/messages.ts";
import "../layout/grid.ts";
import { SCHEMES, type Scheme } from "../design/schemes.ts";
import { SCREEN_CHOICES, type ScreenChoice } from "../layout/screen.ts";
import type { ScreenController } from "../layout/screen-controller.ts";
import type { Editor } from "./editor.ts";
import { type Layer, withSetting } from "./layers.ts";
import { looksLikeAlarm } from "./near-alarm.ts";
import "./still-tile.ts";

const [SMALLEST, LARGEST, STEP] = [80, 200, 10];
/** So many rooms show how it will look. */
const EXAMPLES = 2;

/** One choice out of a few: what is stored, and its word. */
type Option = readonly [value: string, word: string];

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

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      :host {
        max-width: calc(var(--sb-height-tile-tablet) * 6);
      }
      fieldset {
        min-width: 0;
        margin: var(--sb-space-6) 0 0;
        padding: 0;
        border: 0;
      }
      legend {
        padding: 0;
        margin: 0 0 var(--sb-space-2);
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
      }
      p {
        margin: 0 0 var(--sb-space-2);
        font-size: var(--sb-font-size-body);
        color: var(--sb-text-secondary);
        overflow-wrap: anywhere;
      }
      /* The margin of the choices makes the space between them: no gap in the browsers we support. */
      .choices {
        display: flex;
        flex-wrap: wrap;
        margin: calc(var(--sb-space-2) * -1) 0 0 calc(var(--sb-space-2) * -1);
      }
      .choices > * {
        position: relative;
        margin: var(--sb-space-2) 0 0 var(--sb-space-2);
      }
      /* The real input lies over its face, so a finger, a keyboard and a screen reader all find it. */
      input[type="radio"],
      input[type="checkbox"] {
        position: absolute;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        opacity: 0;
        cursor: pointer;
      }
      .face,
      button {
        display: flex;
        align-items: center;
        min-height: var(--sb-height-control);
        padding: var(--sb-space-1) var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-strong) solid transparent;
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-size: var(--sb-font-size-body);
      }
      button {
        cursor: pointer;
      }
      /* Chosen: a border, and a sign that is there without colour too. */
      input:checked + .face {
        border-color: var(--sb-accent);
        font-weight: var(--sb-font-weight-strong);
      }
      input:checked + .face::before {
        content: "";
        flex: none;
        width: var(--sb-space-1);
        height: var(--sb-space-3);
        margin: calc(var(--sb-space-1) * -1) var(--sb-space-3) 0 var(--sb-space-1);
        border: solid var(--sb-accent-text);
        border-width: 0 var(--sb-line-strong) var(--sb-line-strong) 0;
        transform: rotate(45deg);
      }
      input:focus + .face {
        outline: var(--sb-line-ring-width) solid var(--sb-focus);
        outline-offset: var(--sb-line-ring-offset);
      }
      input:focus:not(:focus-visible) + .face {
        outline: none;
      }
      [aria-disabled="true"] {
        color: var(--sb-text-muted);
        cursor: default;
      }
      /* A small picture of the scheme, in its own colours. */
      .scheme .face {
        flex-direction: column;
        align-items: flex-start;
        justify-content: flex-end;
        min-width: calc(var(--sb-height-tile-tablet) - var(--sb-space-3));
        padding: var(--sb-space-3);
        background: var(--sb-surface-page);
        border-color: var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .scheme input:checked + .face {
        border-color: var(--sb-accent);
      }
      .scheme input:checked + .face::before {
        position: absolute;
        top: var(--sb-space-4);
        right: var(--sb-space-4);
      }
      .sample {
        display: flex;
        align-items: center;
        padding: var(--sb-space-1) var(--sb-space-3);
        margin-bottom: var(--sb-space-2);
        background: var(--sb-surface-card);
        color: var(--sb-text-primary);
        border: var(--sb-line-strong) solid var(--sb-accent);
        border-radius: var(--sb-radius-inner);
      }
      .sample::after {
        content: "";
        width: var(--sb-space-3);
        height: var(--sb-space-3);
        margin-left: var(--sb-space-3);
        background: var(--sb-accent);
        border-radius: var(--sb-radius-round);
      }
      .own {
        display: flex;
        align-items: center;
        min-height: var(--sb-height-control);
        margin-top: var(--sb-space-2);
        font-size: var(--sb-font-size-body);
      }
      .own span {
        margin-right: var(--sb-space-3);
      }
      input[type="color"] {
        width: calc(var(--sb-height-tap-min) * 1.5);
        height: var(--sb-height-tap-min);
        padding: var(--sb-space-1);
        background: var(--sb-surface-control);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        cursor: pointer;
      }
      .size {
        display: flex;
        align-items: center;
        min-height: var(--sb-height-control);
        padding: 0 var(--sb-space-3);
        font-size: var(--sb-font-size-body);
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
    `,
  ];

  private get ready(): boolean {
    return this.editor?.phase === "editing";
  }

  /** What the settings say about a key now, the layer below included. */
  private value(key: string): unknown {
    const { editor } = this;
    return editor?.settings[key] ?? editor?.below[key];
  }

  /** Puts a choice in the draft. What the layer below says anyway is not stored. */
  private set(key: string, value: string | number | boolean, normal: unknown): void {
    if (!this.ready) return;
    this.editor?.say(null);
    this.editor?.change((settings, below) => withSetting(settings, below, key, value, normal));
  }

  private radios(
    name: string,
    legend: string,
    options: readonly Option[],
    now: string,
    pick: (value: string) => void,
    note: TemplateResult | typeof nothing = nothing,
    /** What a choice brings along stands under it, so nothing under a finger moves. */
    more: TemplateResult | typeof nothing = nothing,
  ): TemplateResult {
    return html`<fieldset ?disabled=${!this.ready}>
      <legend>${legend}</legend>
      ${note}
      <div class="choices">${options.map(
        ([value, word]) => html`<label>
          <input type="radio" name=${name} .checked=${value === now} @change=${() => pick(value)}>
          <span class="face">${word}</span>
        </label>`,
      )}</div>
      ${more}
    </fieldset>`;
  }

  private useScheme(scheme: Scheme): void {
    this.set("theme", scheme.theme, "device");
    this.set("accent", scheme.accent, "theme");
  }

  private schemes(t: EditWords["look"], theme: string, accent: string): TemplateResult {
    return html`<fieldset ?disabled=${!this.ready}>
      <legend>${t.schemes}</legend>
      <div class="choices">${SCHEMES.map(
        (scheme) => html`<label class="scheme" data-scheme=${scheme.id}>
          <input
            type="radio"
            name="scheme"
            .checked=${scheme.theme === theme && scheme.accent === accent}
            @change=${() => this.useScheme(scheme)}
          >
          <span class="face"><span class="sample" aria-hidden="true">21&deg;</span>${t.scheme[scheme.id]}</span>
        </label>`,
      )}</div>
    </fieldset>`;
  }

  private accent(t: EditWords["look"], accent: string): TemplateResult {
    const own = accent !== "theme";
    return this.radios(
      "accent",
      t.accent,
      [
        ["theme", t.accentOfTheme],
        ["own", t.accentOwn],
      ],
      own ? "own" : "theme",
      (value) => this.set("accent", value === "own" ? this.accentNow() : "theme", "theme"),
      nothing,
      own
        ? html`<label class="own"><span>${t.accentPick}</span><input
            type="color"
            .value=${accent}
            @change=${(event: Event) => this.pickColor(event.target as HTMLInputElement, t)}
          ></label>`
        : nothing,
    );
  }

  /** What a colour of a person's own starts with: the one that is on the screen. */
  private accentNow(): string {
    const { host } = this.getRootNode() as ShadowRoot;
    const theme = THEME_NAMES.find((name) => name === host.getAttribute("data-theme"));
    return colors[theme ?? "black"].accent;
  }

  private pickColor(input: HTMLInputElement, t: EditWords["look"]): void {
    if (/^#[0-9a-f]{6}$/i.test(input.value)) {
      if (!looksLikeAlarm(input.value)) {
        this.set("accent", input.value, "theme");
        return;
      }
      this.editor?.say(t.accentAlarm);
    }
    // The picker shows what is used.
    input.value = String(this.value("accent"));
  }

  private size(t: EditWords["look"]): TemplateResult {
    const now =
      typeof this.value("text_scale") === "number" ? Number(this.value("text_scale")) : 100;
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
    return html`<fieldset>
      <legend>${t.text}</legend>
      <div class="choices">
        ${button("smaller", t.smaller, "\u2212", now - STEP)}
        <span class="size" role="status">${t.percent(now)}</span>
        ${button("larger", t.larger, "+", now + STEP)}
      </div>
    </fieldset>`;
  }

  private easier(t: EditWords["look"]): TemplateResult {
    const wishes: readonly Option[] = [
      ["high_contrast", t.contrast],
      ["extra_labels", t.labels],
      ["reduce_motion", t.motion],
    ];
    return html`<fieldset ?disabled=${!this.ready}>
      <legend>${t.easier}</legend>
      <div class="choices">${wishes.map(
        ([key, word]) => html`<label>
          <input
            type="checkbox"
            name=${key}
            .checked=${this.value(key) === true}
            @change=${(event: Event) =>
              this.set(key, (event.target as HTMLInputElement).checked, false)}
          >
          <span class="face">${word}</span>
        </label>`,
      )}</div>
    </fieldset>`;
  }

  private reset(t: EditWords["look"], layer: "house" | "user"): TemplateResult {
    const empty = Object.keys(this.editor?.settings ?? {}).length === 0;
    return html`<fieldset>
      <legend>${t.reset}</legend>
      <p>${t.resetNote[layer]}</p>
      <button
        type="button"
        class="reset"
        aria-disabled=${empty || !this.ready ? "true" : nothing}
        @click=${() => {
          if (empty || !this.ready) return;
          this.editor?.change((): Layer => ({}));
          this.editor?.say(t.resetDone);
        }}
      >${t.resetDo[layer]}</button>
    </fieldset>`;
  }

  protected override updated(_changed: PropertyValues): void {
    // Each picture has the colours of its own scheme, whatever the page has.
    for (const label of Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".scheme"))) {
      const scheme = SCHEMES.find(({ id }) => id === label.dataset.scheme);
      if (scheme === undefined) continue;
      for (const [name, value] of Object.entries(colors[scheme.theme]))
        label.style.setProperty(`--sb-${name}`, value);
      if (scheme.accent === "theme") continue;
      const own = accentColors(scheme.theme, scheme.accent);
      ACCENTS.forEach((name, index) => {
        label.style.setProperty(`--sb-${name}`, own[index] ?? "");
      });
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
    return html`<p>${t.hint}</p>
      <snugboard-grid class="examples">${rooms.slice(0, EXAMPLES).map(
        (id) => html`<snugboard-still-tile
          .home=${shown}
          area-id=${id}
          language=${language}
          ?compact=${device?.screen === "phone"}
        ></snugboard-still-tile>`,
      )}</snugboard-grid>
      ${this.schemes(t, theme, accent)}
      ${this.radios(
        "theme",
        t.theme,
        (["device", ...THEME_NAMES] as const).map((name) => [name, t.themes[name]] as const),
        theme,
        (value) => this.set("theme", value, "device"),
      )}
      ${this.accent(t, accent)}
      ${this.size(t)}
      ${this.easier(t)}
      ${this.radios(
        "screen",
        t.screen,
        SCREEN_CHOICES.map((name) => [name, t.screens[name]] as const),
        device?.choice ?? "auto",
        (value) => {
          device?.setChoice(value as ScreenChoice);
          editor.say(t.screenKept);
        },
        html`<p>${t.screenNote}</p>`,
      )}
      ${this.reset(t, editor.layer === "house" ? "house" : "user")}`;
  }
}

if (!customElements.get("snugboard-edit-look")) {
  customElements.define("snugboard-edit-look", EditLook);
}
