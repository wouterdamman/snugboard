// <snugboard-edit-setup>: the questions of the setup (contract 2.2), one card in the middle of the page.
// On a phone that is all; on a wider screen a small Home stands next to the question and shows what
// every answer does (decision 0046). A question is a part of the gear menu with other words, so it stores
// the same and shows at once on the whole page too. What opens a door is the list of the safety settings,
// which the page gives to this one. Names of rooms are hostile input and go in as text.
import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import "../app/shared.ts";
import { modelOf } from "../data/cache.ts";
import type { Entity, HomeSnapshot } from "../home/types.ts";
import { type EditWords, editWords } from "../i18n/edit.ts";
import { firstMessagesFor, LANGUAGES } from "../i18n/first.ts";
import type { SetupWords } from "../i18n/setup.ts";
import { icon, iconStyles } from "../icons/icons.ts";
import { scrollerOf } from "../layout/frame.ts";
import "./edit-bar.ts";
import type { Editor, Question } from "./editor.ts";
import { put, withRoomHidden } from "./layers.ts";
import { EditLook } from "./look.ts";
import { renderRows, renderSwitch } from "./picks.ts";
import { withHiddenRooms } from "./rooms.ts";
import { stepStyles } from "./step.ts";

/** So many rooms in the example. */
const EXAMPLES = 6;
/** The example needs so much room, in tiles. Less, and the question is alone. */
const WIDE = 6.4;
/** And the card itself so much, from the top to the end. */
const HIGH = 6;

/** What may be in the example: how a room looks, and never what protects the house. */
function isCalm({ domain, state }: Entity): boolean {
  if (state?.availability !== "available") return false;
  if (domain !== "sensor") return domain === "light" || domain === "media_player";
  return state.attributes.get("device_class") === "temperature";
}

/** The home without locks, doors and detectors: an example must never look like an alarm. */
function calmHome(home: HomeSnapshot): HomeSnapshot {
  const entities = new Map(Array.from(home.entities).filter(([, entity]) => isCalm(entity)));
  const { settings } = home;
  return {
    ...home,
    entities,
    ...(settings === undefined ? {} : { settings: { ...settings, safety: undefined } }),
  };
}

export class EditSetup extends EditLook {
  static override properties = {
    ...EditLook.properties,
    words: { attribute: false },
    doors: { attribute: false },
    wide: { state: true },
    phone: { state: true },
    low: { state: true },
  };

  declare words: SetupWords;
  /** The list of the last question, from the page around this one. */
  declare doors: unknown;
  /** There is room for the example. */
  declare private wide: boolean;
  declare private phone: boolean;
  private observer: ResizeObserver | undefined;
  /** The card as it is by itself is higher than the screen. */
  declare private low: boolean;
  /** The question that had the focus. */
  private told: Question | null = null;
  private calm: { readonly from: HomeSnapshot; readonly to: HomeSnapshot } | null = null;

  constructor() {
    super();
    this.doors = nothing;
    this.wide = false;
    this.phone = true;
    this.low = false;
    this.addEventListener("keydown", (event) => this.onKey(event));
  }

  static override styles = [
    ...EditLook.styles,
    iconStyles,
    stepStyles,
    css`
      /* In the middle of what is free of the screen. */
      :host {
        display: flex;
        align-items: center;
        justify-content: center;
        max-width: none;
        min-height: calc(100vh - var(--above, 0) - var(--sb-space-4));
        padding-top: var(--sb-space-4);
      }
      .card {
        flex: 0 1 calc(var(--sb-height-tile-tablet) * 5);
        min-width: 0;
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: calc(var(--sb-radius-card) + var(--sb-space-2));
      }
      .question {
        display: flex;
        flex-direction: column;
        min-width: 0;
        min-height: calc(var(--sb-height-tile-tablet) * 5);
        padding: var(--sb-space-5) var(--sb-space-7) 0;
      }
      /* A low screen: the card is as high as the screen, so that its end is in sight too. */
      .low .question {
        min-height: calc(100vh - var(--above, 0) - var(--sb-space-7));
      }
      .wide {
        flex-basis: calc(var(--sb-height-tile-tablet) * 9);
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(0, 40%);
      }
      /* On a phone the page is the card. */
      :host([phone]) {
        align-items: stretch;
        padding-top: var(--sb-space-2);
      }
      [phone] {
        flex: 1 1 100%;
        display: flex;
        background: none;
        border: 0;
      }
      [phone] .question {
        flex: 1 1 100%;
        padding: 0;
      }
      .top {
        display: flex;
        align-items: center;
        margin: 0 calc(var(--sb-space-3) * -1) var(--sb-space-4);
      }
      .top button {
        flex: none;
        justify-content: center;
        min-width: var(--sb-height-tap-min);
        min-height: var(--sb-height-tap-min);
        padding: 0 var(--sb-space-3);
        background: none;
        color: var(--sb-text-secondary);
      }
      .progress {
        flex: 1 1 0;
        display: flex;
        margin: 0 var(--sb-space-2);
      }
      .progress i {
        flex: 1 1 0;
        height: var(--sb-space-1);
        margin: 0 calc(var(--sb-space-1) / 2);
        background: var(--sb-track);
        border-radius: var(--sb-space-1);
      }
      .progress .done {
        background: var(--sb-accent);
      }
      #step {
        margin: 0 0 var(--sb-space-1);
      }
      .text {
        margin: 0 0 var(--sb-space-5);
      }
      .body > fieldset:first-child {
        margin-top: 0;
      }
      .language .face {
        min-height: calc(var(--sb-height-row-large) + var(--sb-space-2));
        font-size: var(--sb-font-size-row-title);
      }
      /* Nothing is said about reading the settings when it is over at once. */
      @media (prefers-reduced-motion: no-preference) {
        .wait {
          animation: show var(--sb-duration-slow) var(--sb-easing-standard) 1s both;
        }
        @keyframes show {
          from {
            opacity: 0;
          }
        }
      }
      snugboard-edit-bar {
        position: sticky;
        bottom: 0;
        z-index: 2;
        margin-top: auto;
        padding: var(--sb-space-5) 0 var(--sb-space-5);
        background: var(--sb-surface-card);
      }
      [phone] snugboard-edit-bar {
        padding: var(--sb-space-4) 0;
        background: var(--sb-surface-page);
      }
      .example {
        padding: var(--sb-space-5) var(--sb-space-4);
        border-left: var(--sb-line-hairline) solid var(--sb-line);
      }
      .example > p {
        display: flex;
        align-items: center;
        min-height: var(--sb-height-tap-min);
        margin: 0 0 var(--sb-space-3);
      }
      .screen {
        position: sticky;
        top: var(--sb-space-4);
        max-height: calc(100vh - var(--sb-height-tile-tablet) * 1.5);
        padding: var(--sb-space-4) var(--sb-space-3);
        overflow: hidden;
        background: var(--sb-surface-page);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .screen .home {
        margin: 0 0 var(--sb-space-3);
        color: var(--sb-text-primary);
        font-size: var(--sb-font-size-number-small);
        font-weight: var(--sb-font-weight-light);
      }
      .screen snugboard-grid {
        /* In letters too: two next to each other only while the names fit. */
        --sb-grid-min: calc(var(--sb-height-tile-phone) + var(--sb-font-size-body) * 4.1);
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    // The page can get another width without the window: Home Assistant opens its menu beside it.
    if (typeof ResizeObserver === "function") {
      this.observer = new ResizeObserver(this.measure);
      this.observer.observe(this);
    }
    window.addEventListener("resize", this.measure);
  }

  override disconnectedCallback(): void {
    this.observer?.disconnect();
    window.removeEventListener("resize", this.measure);
    super.disconnectedCallback();
  }

  private readonly measure = (): void => {
    const { top, width } = this.getBoundingClientRect();
    const tile = Number.parseFloat(
      getComputedStyle(this).getPropertyValue("--sb-height-tile-tablet"),
    );
    this.wide = width >= tile * WIDE;
    this.phone = this.device?.screen === "phone";
    this.low = window.innerHeight < tile * HIGH;
    // What stands above this page: nothing in Home Assistant, unless there is no connection.
    this.style.setProperty("--above", `${Math.max(0, top + scrollerOf(this).scrollTop)}px`); // floor-ok: a length
  };

  /** Escape leaves the questions, as the cross does. In a box to search it empties the box first. */
  private onKey(event: KeyboardEvent): void {
    const [from] = event.composedPath();
    if (event.key !== "Escape") return;
    // The browser empties it.
    if (from instanceof HTMLInputElement && from.type === "search" && from.value) return;
    if (this.ready) this.editor?.leave();
  }

  /** Each language in its own words, for whoever cannot read the one that is on the screen. */
  private ownLanguage(t: EditWords["look"]): TemplateResult {
    return html`<fieldset class="language" ?disabled=${!this.ready} aria-labelledby="step">${renderRows(
      "language",
      LANGUAGES.map((value) => ({ value, word: t.languages[value], lang: value })),
      this.language,
      (value) => this.editor?.change((settings) => put(settings, "language", value)),
    )}</fieldset>`;
  }

  private houseLanguage(t: EditWords["look"]): TemplateResult {
    return this.group(
      this.words.houseLanguage,
      renderRows(
        "language",
        [
          { value: "home_assistant", word: this.words.ownProfile },
          ...LANGUAGES.map((value) => ({ value, word: t.languages[value] })),
        ],
        String(this.value("language") ?? "home_assistant"),
        (value) => this.set("language", value, "home_assistant"),
      ),
    );
  }

  /** Every room, with a switch: on Home or not. */
  private rooms(editor: Editor): TemplateResult | typeof nothing {
    const { home } = this;
    if (home === undefined || home.freshness === "loading") return nothing;
    const model = withHiddenRooms(home);
    const ids = model.floors.reduce<string[]>((all, floor) => all.concat(floor.roomIds), []);
    const { unnamed } = firstMessagesFor(this.language).tile;
    return html`<fieldset ?disabled=${!this.ready} aria-labelledby="step">
      <div class="rows">${ids.map((id, index) =>
        renderSwitch(
          `room-${index}`,
          model.rooms.get(id)?.name || unnamed,
          "",
          !editor.isHidden(id),
          (on) => editor.change((settings, below) => withRoomHidden(settings, below, id, !on)),
        ),
      )}</div>
    </fieldset>`;
  }

  private body(editor: Editor, question: Question): unknown {
    const t = editWords(this.language).look;
    if (question === "safety") return this.doors;
    // While it reads there is nothing to show: a choice that nobody made would look like one.
    if (editor.phase === "opening")
      return editor.problem === null
        ? html`<p class="wait">${editWords(this.language).opening}</p>`
        : nothing;
    if (question === "language") return this.ownLanguage(t);
    if (question === "rooms") return this.rooms(editor);
    return question === "house"
      ? html`${this.themes(t)}${this.houseLanguage(t)}`
      : html`${this.group(t.text, this.sizes(t))}${this.fonts(t)}${this.easier(t)}`;
  }

  /** The real rooms in the real look, as a picture. A screen reader hears every choice itself. */
  private example(editor: Editor, home: HomeSnapshot): TemplateResult {
    const shown = editor.preview(home);
    if (this.calm?.from !== shown) this.calm = { from: shown, to: calmHome(shown) };
    const calm = this.calm.to;
    const model = modelOf(calm);
    const rooms =
      home.freshness === "loading"
        ? []
        : model.floors.reduce<string[]>((all, floor) => all.concat(floor.roomIds), []);
    // A room with nothing calm in it would say that it is empty, and it is not.
    const full = rooms.filter((id) => model.rooms.get(id)?.items.length);
    return html`<aside class="example" aria-hidden="true">
      <p>${this.words.example}</p>
      <div class="screen">
        <p class="home">${firstMessagesFor(this.language).shell.home}</p>
        <snugboard-grid>${(full.length > 0 ? full : rooms).slice(0, EXAMPLES).map(
          (id) => html`<snugboard-still-tile
            .home=${calm}
            area-id=${id}
            language=${this.language}
            compact
          ></snugboard-still-tile>`,
        )}</snugboard-grid>
      </div>
    </aside>`;
  }

  /**
   * The language that this person sees now is chosen beforehand, in the draft, so that Next keeps what
   * the screen says. Not when the setup was done before: then the absence of a language is a choice.
   * It is not a change of the person: whoever leaves here is not asked about it.
   * The house has nothing beforehand: somebody with another language keeps that of their own profile.
   */
  private fill(editor: Editor): void {
    if (editor.question !== "language" || editor.filled) return;
    editor.filled = true;
    const { language } = this;
    if (
      editor.first &&
      LANGUAGES.every((name) => name !== editor.settings.language) &&
      LANGUAGES.some((name) => name === language)
    )
      editor.fill((settings) => put(settings, "language", language));
  }

  /** The title gets the focus with every question, so that a screen reader says it. */
  focusStep(): void {
    this.renderRoot.querySelector<HTMLElement>("#step")?.focus({ preventScroll: true });
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // The page takes its own title away after this one was made.
    this.measure();
    const { editor } = this;
    if (!this.ready || editor?.question == null) return;
    if (this.told !== editor.question) {
      this.told = editor.question;
      scrollerOf(this).scrollTop = 0;
      this.focusStep();
    }
    this.fill(editor);
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor, home, language, words } = this;
    const question = editor?.question;
    if (editor === null || !question) return nothing;
    const t = editWords(language);
    const { phone } = this;
    if (phone) this.setAttribute("phone", "");
    else this.removeAttribute("phone");
    const wide = !phone && this.wide && home !== undefined;
    const [place, total] = editor.place;
    const wait = editor.phase === "saving" ? "true" : nothing;
    const { title, text } = words[question];
    // The question whether the house may be less safe stands alone: it has its own two answers.
    const asking = editor.phase === "asking";
    return html`<div class="card ${wide ? "wide" : ""} ${this.low ? "low" : ""}" ?phone=${phone}>
      <section class="question" aria-labelledby=${asking ? nothing : "step"}>
        <div class="top" ?hidden=${asking}>
          <button
            type="button"
            class="leave"
            aria-label=${t.leaveSetup}
            aria-disabled=${wait}
            @click=${() => editor.leave()}
          >${icon("close")}</button>
          <span class="progress" aria-hidden="true">${Array.from(
            { length: total },
            (_, index) => html`<i class=${index < place ? "done" : ""}></i>`,
          )}</span>
          <button
            type="button"
            class="skip"
            aria-disabled=${wait}
            @click=${() => void editor.skip()}
          >${t.skip}</button>
        </div>
        <h1 id="step" tabindex="-1" class=${asking ? "sr-only" : ""}><span class="sr-only">${t.step(place, total)}</span> ${title}</h1>
        <p class="text" ?hidden=${asking}>${text}</p>
        <div class="body">${this.body(editor, question)}</div>
        <snugboard-edit-bar inside ?away=${asking} .editor=${editor} .home=${home} language=${language}></snugboard-edit-bar>
      </section>
      ${wide ? this.example(editor, home) : nothing}
    </div>`;
  }
}

if (!customElements.get("snugboard-edit-setup"))
  customElements.define("snugboard-edit-setup", EditSetup);
