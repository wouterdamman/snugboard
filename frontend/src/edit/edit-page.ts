// <snugboard-edit-page>: what stands in the place of a page while somebody changes the dashboard: the
// rooms (the pencil, contract 2.4), how it looks (the gear, contract 2.3b) or what protects the house
// (contract 2.5b). The first load knows only this one name. A screen that is rarely opened is a file of
// its own, with its words, and this element fetches it.
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { loadPart, type PartResult } from "../app/load-part.ts";
import { renderNotice } from "../cards/base/notice.ts";
import { renderLoadFailure } from "../cards/load-failure.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { editWords } from "../i18n/edit.ts";
import type { FileWords } from "../i18n/file.ts";
import type { Language } from "../i18n/messages.ts";
import type { ModulesWords } from "../i18n/modules.ts";
import type { RoomWords } from "../i18n/room.ts";
import type { SafetyWords } from "../i18n/safety.ts";
import type { SetupWords } from "../i18n/setup.ts";
import { worst } from "../i18n/words.ts";
import type { ScreenController } from "../layout/screen-controller.ts";
import { EditBar } from "./edit-bar.ts";
import type { Editor } from "./editor.ts";
import "./home.ts";
import "./leave.ts";

// Constants, because `loadPart` shares one import between two calls with the same function.
const PAGES = {
  // Its words are the ones of the edit mode.
  gear: { file: () => import("./look.ts"), en: null, nl: null },
  safety: {
    file: () => import("./safety-page.ts"),
    en: () => import("../i18n/en-safety.ts"),
    nl: () => import("../i18n/nl-safety.ts"),
  },
  setup: {
    file: () => import("./setup-page.ts"),
    en: () => import("../i18n/en-setup.ts"),
    nl: () => import("../i18n/nl-setup.ts"),
  },
  file: {
    file: () => import("./file-page.ts"),
    en: () => import("../i18n/en-file.ts"),
    nl: () => import("../i18n/nl-file.ts"),
  },
  modules: {
    file: () => import("./modules-page.ts"),
    en: () => import("../i18n/en-modules.ts"),
    nl: () => import("../i18n/nl-modules.ts"),
  },
  room: {
    file: () => import("./room-page.ts"),
    en: () => import("../i18n/en-room.ts"),
    nl: () => import("../i18n/nl-room.ts"),
  },
} as const;
type Page = keyof typeof PAGES;
interface Part {
  /** The language that was asked for last. */
  language: Language;
  file: PartResult | "loading";
  words: unknown;
  /** There was a language that arrived: the page can be drawn. */
  here: boolean;
}
const TAGS = {
  gear: "snugboard-edit-look",
  safety: "snugboard-edit-safety",
  setup: "snugboard-edit-setup",
  file: "snugboard-edit-file",
  modules: "snugboard-edit-modules",
  room: "snugboard-edit-room",
} as const;

export class EditPage extends LitElement {
  static override properties = {
    home: { attribute: false },
    // The same object with something else in it: the shell draws only when it changed.
    editor: { attribute: false, hasChanged: () => true },
    device: { attribute: false, hasChanged: () => true },
    language: {},
  };

  declare home: HomeSnapshot | undefined;
  declare editor: Editor | null;
  declare device: ScreenController | undefined;
  declare language: Language;
  /** The files of each page that was opened. Two at a time: the setup has the list of another one in it. */
  private readonly parts = new Map<Page, Part>();

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
  }

  // Part of the shell: its styles, and the focus inside it, are those of the page.
  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  /** Fetches a page and its words, once per language. */
  private fetchPage(page: Page, language: Language): Part {
    const was = this.parts.get(page);
    const part: Part = {
      language,
      file: "loading",
      words: was?.words,
      here: was?.here === true,
    };
    this.parts.set(page, part);
    let words: unknown;
    const importWords = PAGES[page][language];
    void Promise.all([
      loadPart(
        PAGES[page].file as () => Promise<object>,
        () => customElements.get(TAGS[page]) !== undefined,
      ),
      importWords === null
        ? ("ready" as const)
        : loadPart(importWords as () => Promise<{ WORDS: unknown }>, ({ WORDS }) => {
            words = WORDS;
            return typeof WORDS === "object" && WORDS !== null;
          }),
    ]).then((results) => {
      if (this.parts.get(page) !== part) return;
      part.words = words;
      part.file = worst(results);
      part.here = part.file === "ready";
      this.requestUpdate();
    });
    return part;
  }

  private page(page: Page, made: (words: never) => TemplateResult): TemplateResult {
    const { language } = this;
    const kept = this.parts.get(page);
    const part = kept?.language === language ? kept : this.fetchPage(page, language);
    if (part.file === "failed")
      return renderLoadFailure(language, () => {
        this.fetchPage(page, language);
        this.requestUpdate();
      });
    if (part.file === "broken") return renderLoadFailure(language, null);
    // Another language: the page stays, with the focus in it, until its words are here.
    if (!part.here) return html`<p>${renderNotice("loading", language)}</p>`;
    return made(part.words as never);
  }

  /** What a person has to know here. On the page and not in the bar, which must stay low on a phone. */
  private note({ phase, view, layer, address, everybodysLook }: Editor): string {
    const t = editWords(this.language);
    if (phase === "opening" || phase === "leaving" || view === "setup" || view === "safety")
      return "";
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const parts = [
      everybodysLook ? t.everybodysLook : layer === "house" ? t.houseNote : "",
      view === "pencil" && address.page === "home" ? (touch ? t.home.hold : t.home.drag) : "",
    ];
    return parts.filter(Boolean).join(" ");
  }

  protected override render(): TemplateResult | typeof nothing {
    const { editor } = this;
    if (editor === null) return nothing;
    // Always there, so that a screen reader hears it when "For everybody" changes it.
    const leaving = editor.phase === "leaving";
    return html`<p class="edit-note no-rooms" role="status">${this.note(editor)}</p>
      ${
        leaving
          ? html`<snugboard-edit-leave
              .editor=${editor}
              language=${this.language}
              ?alone=${this.editor?.view === "setup"}
            ></snugboard-edit-leave>`
          : nothing
      }
      <div ?hidden=${leaving}>${this.content()}</div>`;
  }

  /** After "Stay here" the title gets the focus: the buttons are gone. */
  protected override updated(): void {
    this.standAlone(this.editor?.view === "setup" && this.parts.get("setup")?.here === true);
    const leaving = this.editor?.phase === "leaving";
    if (leaving === this.left) return;
    this.left = leaving;
    const { phase } = this.editor ?? {};
    if (phase === "editing" || phase === "asking")
      (this.setup() ?? (this.getRootNode() as ShadowRoot))
        .querySelector<HTMLElement>("#step, .page-title")
        ?.focus();
  }
  private left = false;

  /** The inside of the questions, when they are on the screen. */
  private setup(): ShadowRoot | null | undefined {
    return this.querySelector("snugboard-edit-setup")?.shadowRoot;
  }

  /**
   * The questions of the setup have their own title and buttons (decision 0046), so the ones of the page
   * go away. Done here and not in the shell: that is in the first load, and this is for who is asked.
   */
  private standAlone(alone: boolean): void {
    if (alone === this.hid.length > 0) return;
    const root = this.getRootNode();
    if (alone && root instanceof ShadowRoot)
      this.hid = Array.from(root.querySelectorAll<HTMLElement>(".top, snugboard-edit-bar"));
    for (const one of this.hid) {
      if (one instanceof EditBar) {
        one.away = alone;
        // A frame without a navigation draws no bar.
        one.slot = alone ? "away" : "nav";
      } else one.style.display = alone ? "none" : "";
    }
    if (!alone) this.hid = [];
  }
  private hid: HTMLElement[] = [];

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.standAlone(false);
  }

  private content(): TemplateResult | typeof nothing {
    const { home, editor, device, language } = this;
    if (editor === null) return nothing;
    const page = editor.address;
    const { view } = editor;
    const safety = () =>
      this.page(
        "safety",
        (words: SafetyWords) => html`<snugboard-edit-safety
          .editor=${editor}
          .home=${this.home}
          .words=${words}
          language=${this.language}
        ></snugboard-edit-safety>`,
      );
    if (view === "safety") return safety();
    if (view === "setup")
      return this.page(
        "setup",
        (words: SetupWords) => html`<snugboard-edit-setup
          .editor=${editor}
          .home=${this.home}
          .device=${device}
          .words=${words}
          .doors=${editor.question === "safety" ? safety() : nothing}
          language=${this.language}
        ></snugboard-edit-setup>`,
      );
    if (view === "file")
      return this.page(
        "file",
        (words: FileWords) => html`<snugboard-edit-file
          .editor=${editor}
          .home=${this.home}
          .words=${words}
          language=${this.language}
        ></snugboard-edit-file>`,
      );
    if (view === "modules")
      return this.page(
        "modules",
        (words: ModulesWords) => html`<snugboard-edit-modules
          .editor=${editor}
          .home=${this.home}
          .words=${words}
          language=${this.language}
        ></snugboard-edit-modules>`,
      );
    if (page.page === "room" || page.page === "loose")
      return this.page(
        "room",
        (words: RoomWords) => html`<snugboard-edit-room
          .editor=${editor}
          .home=${this.home}
          .areaId=${page.page === "room" ? page.areaId : null}
          .words=${words}
          language=${this.language}
        ></snugboard-edit-room>`,
      );
    return editor.view === "gear"
      ? this.page(
          "gear",
          () => html`<snugboard-edit-look
            .editor=${editor}
            .home=${home}
            .device=${device}
            language=${language}
          ></snugboard-edit-look>`,
        )
      : html`<snugboard-edit-home
          .editor=${editor}
          .home=${home}
          language=${language}
          screen=${device?.screen ?? "phone"}
        ></snugboard-edit-home>`;
  }
}

if (!customElements.get("snugboard-edit-page")) {
  customElements.define("snugboard-edit-page", EditPage);
}
