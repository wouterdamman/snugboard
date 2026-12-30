// <snugboard-edit-page>: what stands in the place of a page while somebody changes the dashboard: the
// rooms (the pencil, contract 2.4), how it looks (the gear, contract 2.3b) or what protects the house
// (contract 2.5b). The first load knows only this one name. A screen that is rarely opened is a file of
// its own, with its words, and this element fetches it.
import { html, LitElement, nothing, type TemplateResult } from "lit";
import { loadPart, type PartResult } from "../app/load-part.ts";
import { renderNotice } from "../cards/base/notice.ts";
import { renderLoadFailure } from "../cards/load-failure.ts";
import type { HomeSnapshot } from "../home/types.ts";
import type { Language } from "../i18n/messages.ts";
import type { SafetyWords } from "../i18n/safety.ts";
import { worst } from "../i18n/words.ts";
import type { ScreenController } from "../layout/screen-controller.ts";
import type { Editor } from "./editor.ts";
import "./home.ts";
import "./look.ts";

// Constants, because `loadPart` shares one import between two calls with the same function.
const SAFETY = () => import("./safety-page.ts");
const SAFETY_WORDS = {
  en: () => import("../i18n/en-safety.ts"),
  nl: () => import("../i18n/nl-safety.ts"),
};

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
  private words: Partial<Record<Language, SafetyWords>> = {};
  private file: PartResult | "loading" | "idle" = "idle";
  private fileFor: Language | null = null;

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
  }

  // Part of the shell: its styles, and the focus inside it, are those of the page.
  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  /** Fetches the safety page and its words, once per language. */
  private fetchSafety(language: Language): void {
    this.file = "loading";
    this.fileFor = language;
    void Promise.all([
      loadPart(SAFETY, (part) => typeof part.EditSafety === "function"),
      loadPart(SAFETY_WORDS[language], ({ WORDS }) => {
        this.words[language] = WORDS;
        return typeof WORDS === "object" && WORDS !== null;
      }),
    ]).then((results) => {
      if (this.fileFor !== language) return;
      this.file = worst(results);
      this.requestUpdate();
    });
  }

  private safety(editor: Editor): TemplateResult {
    const { language } = this;
    if (this.fileFor !== language) this.fetchSafety(language);
    if (this.file === "failed")
      return renderLoadFailure(language, () => {
        this.fetchSafety(language);
        this.requestUpdate();
      });
    if (this.file === "broken") return renderLoadFailure(language, null);
    // While it reads, the bar says so.
    if (this.file !== "ready") return html`<p>${renderNotice("loading", language)}</p>`;
    return html`<snugboard-edit-safety
      .editor=${editor}
      .home=${this.home}
      .words=${this.words[language]}
      language=${language}
    ></snugboard-edit-safety>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { home, editor, device, language } = this;
    if (editor === null) return nothing;
    if (editor.view === "safety") return this.safety(editor);
    return editor.view === "gear"
      ? html`<snugboard-edit-look
          .editor=${editor}
          .home=${home}
          .device=${device}
          language=${language}
        ></snugboard-edit-look>`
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
