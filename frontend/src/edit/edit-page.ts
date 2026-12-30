// <snugboard-edit-page>: what stands in the place of the home while somebody changes the dashboard: the
// rooms (the pencil, contract 2.4) or how it looks (the gear, contract 2.3b). The first load knows
// only this one name.
import { html, LitElement, nothing, type TemplateResult } from "lit";
import type { HomeSnapshot } from "../home/types.ts";
import type { Language } from "../i18n/messages.ts";
import type { ScreenController } from "../layout/screen-controller.ts";
import type { Editor } from "./editor.ts";
import "./home.ts";
import "./look.ts";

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

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
  }

  // Part of the shell: its styles, and the focus inside it, are those of the page.
  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { home, editor, device, language } = this;
    if (editor === null) return nothing;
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
