// <snugboard-edit-bar>: takes the place of the navigation while somebody changes the dashboard. It
// says for whom the change is and what went wrong, and has the two ways out: Cancel and Done.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { keptEditor } from "../app/kept-editor.ts";
import { modelOf } from "../data/cache.ts";
import { securitySummary } from "../data/security.ts";
import { baseStyles, focusStyles } from "../design/styles.ts";
import type { HomeSnapshot } from "../home/types.ts";
import { type EditWords, editWords } from "../i18n/edit.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import { securityLineWords } from "../i18n/security-line.ts";
import { firstIcon, iconStyles } from "../icons/first.ts";
import type { Editor } from "./editor.ts";
import { keepSteps } from "./steps.ts";

/** So many things of somebody else are named; the rest is a number. */
const SHOWN = 3;

export class EditBar extends LitElement {
  static override properties = {
    // The same object with something else in it: the shell draws only when it changed.
    editor: { attribute: false, hasChanged: () => true },
    home: { attribute: false },
    language: {},
    inside: { type: Boolean },
    away: { type: Boolean },
  };

  declare editor: Editor | null;
  /** For the names of rooms that somebody else changed. */
  declare home: HomeSnapshot | undefined;
  declare language: string;

  /** At the end of a question of the setup, with its own form. */
  declare inside: boolean;
  /** The page has one of its own now, so this one shows nothing. */
  declare away: boolean;

  /** A test replaces it. */
  reload: () => void = () => location.reload();

  constructor() {
    super();
    this.editor = null;
    this.language = "en";
    this.inside = false;
    this.away = false;
  }

  static override styles = [
    baseStyles,
    focusStyles,
    iconStyles,
    css`
      :host {
        display: block;
        padding: var(--sb-space-3) var(--sb-space-4);
      }
      .alarm {
        margin: 0 0 var(--sb-space-3);
        color: var(--sb-alarm);
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-strong);
        overflow-wrap: anywhere;
      }
      .alarm .sb-icon {
        vertical-align: middle;
      }
      .row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        margin: calc(var(--sb-space-2) * -1) 0 0;
      }
      .status {
        flex: 1 1 calc(var(--sb-height-tile-tablet) * 1.4);
        min-width: 0;
        margin: var(--sb-space-2) var(--sb-space-3) 0 0;
        font-size: var(--sb-font-size-body);
        overflow-wrap: anywhere;
      }
      .status p {
        margin: 0;
      }
      .problem {
        font-weight: var(--sb-font-weight-strong);
      }
      button {
        min-height: var(--sb-height-control);
        margin: var(--sb-space-2) 0 0 var(--sb-space-2);
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-size: var(--sb-font-size-body);
        cursor: pointer;
      }
      /* Not one of the two ways out. */
      .switch {
        background: none;
      }
      .main:not([aria-disabled]) {
        background: var(--sb-accent);
        color: var(--sb-on-accent);
        border-color: var(--sb-accent);
        font-weight: var(--sb-font-weight-strong);
      }
      /* One wide button, and the way back before it. What went wrong stands above them. */
      .inside {
        margin: 0;
      }
      .inside .status {
        flex: 0 0 100%;
        margin: 0;
      }
      .inside .status p:not(:empty) {
        margin: 0 0 var(--sb-space-3);
      }
      .inside button {
        margin: 0;
        padding: 0 var(--sb-space-5);
      }
      .inside .main {
        flex: 1 1 0;
      }
      .inside .before {
        margin-right: var(--sb-space-3);
      }
      [aria-disabled] {
        color: var(--sb-text-secondary);
        cursor: default;
      }
    `,
  ];

  protected override updated(): void {
    keepSteps(this.editor);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    // Built again by Home Assistant, or over.
    if (keptEditor() === null) keepSteps(null);
  }

  /** The button on the right: what helps now. */
  private main(editor: Editor): TemplateResult {
    const t = editWords(this.language);
    const load = firstMessagesFor(this.language).load;
    const button = (word: string, act: (() => void) | null) => html`<button
      type="button"
      class="main"
      aria-disabled=${act === null ? "true" : nothing}
      @click=${act}
    >${word}</button>`;
    if (editor.problem === "outdated") return button(load.reload, () => this.reload());
    if (editor.phase === "saving") return button(t.saving, null);
    if (editor.phase === "asking") return button(t.done, null);
    if (editor.phase === "opening")
      return editor.problem === null
        ? button(t.done, null)
        : button(load.retry, () => void editor.open());
    const [place, total] = editor.place;
    // What went wrong says "choose Done again", so the button says that then.
    return button(
      place < total && editor.problem === null ? t.further : t.done,
      () => void editor.done(),
    );
  }

  /** The line under it: what went wrong, else what just happened. How it works is on the page. */
  private news(editor: Editor, t: EditWords): TemplateResult | typeof nothing {
    const { phase, problem } = editor;
    if (problem !== null)
      return html`<p class="problem">${problem === "conflict" ? `${this.others(editor, t)} ` : ""}${t.problems[problem]}</p>`;
    if (phase === "asking" || phase === "leaving") return html`<p class="problem">${t.asking}</p>`;
    if (phase !== "editing") return nothing;
    return html`<p>${editor.said ?? ""}</p>`;
  }

  /** What somebody else saved in between, in a sentence. Names are data: text only. */
  private others(editor: Editor, t: EditWords): string {
    const words = t.others;
    const rooms = this.home === undefined ? undefined : modelOf(this.home).rooms;
    const parts = editor.theirs.map(({ what, room, mine }) => {
      const name = rooms?.get(room ?? "")?.name || firstMessagesFor(this.language).tile.unnamed;
      const text = what === "hidden" || what === "shown" ? words[what](name) : words[what];
      return mine ? `${text} ${words.mine}` : text;
    });
    const more = parts.length - SHOWN;
    if (more > 0) parts.splice(SHOWN, more, words.more(more));
    return `${words.before} ${parts.join(", ")}${words.after}`;
  }

  /** An alarm is in sight wherever somebody is in here, also far down a long page. Names are data: text only. */
  private alarm(): TemplateResult | typeof nothing {
    const all = this.home === undefined ? [] : securitySummary(modelOf(this.home)).alarm;
    const rest = all.length - SHOWN;
    return all.length === 0
      ? nothing
      : html`<p class="alarm" role="alert">${firstIcon("alarm")} ${
          securityLineWords(this.language).alarmNames
        }: ${all
          .slice(0, SHOWN)
          .map(({ name }) => name || firstMessagesFor(this.language).tile.unnamed)
          .join(", ")}${rest > 0 ? ` +${rest}` : ""}</p>`;
  }

  /** The same changes for the house, or only for the person. Administrators only. */
  private other(editor: Editor, t: EditWords): TemplateResult | typeof nothing {
    if (
      !editor.mayEditHouse ||
      editor.phase !== "editing" ||
      editor.layer === "safety" ||
      editor.view === "setup" ||
      // What a file changes depends on the layer that it goes into.
      (editor.view === "file" && editor.dirty)
    )
      return nothing;
    const to = editor.layer === "user" ? "house" : "user";
    return html`<button type="button" class="switch" @click=${() => editor.setLayer(to)}>
      ${t.switchTo[to]}
    </button>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const editor = this.editor;
    if (editor === null || this.away) return nothing;
    const t = editWords(this.language);
    const { phase, problem } = editor;
    const reading = phase === "opening" && problem === null;
    const { inside } = this;
    return html`${this.alarm()}<div class="row ${inside ? "inside" : ""}" role="region" aria-label=${t.bar}>
      <div class="status" role="status" aria-atomic="false">
        ${inside ? nothing : html`<p>${reading ? t.opening : t.layer[editor.layer]}</p>`}
        ${this.news(editor, t)}
      </div>
      ${phase === "leaving" || (inside && phase === "asking") ? nothing : this.ways(editor, t)}
    </div>`;
  }

  /** The ways out of this screen. Not while the page asks what has to happen with the changes. */
  private ways(editor: Editor, t: EditWords): TemplateResult {
    const wait = editor.phase === "saving" ? "true" : nothing;
    return html`${this.other(editor, t)}
      ${
        editor.step > 0
          ? html`<button type="button" class="before" aria-disabled=${wait} @click=${() => editor.back()}>${t.before}</button>`
          : nothing
      }
      ${
        // In a question of the setup that is "Skip", at its top.
        this.inside
          ? nothing
          : html`<button type="button" class="cancel" aria-disabled=${wait} @click=${() => editor.cancel()}>${t.cancel}</button>`
      }
      ${this.main(editor)}`;
  }
}

if (!customElements.get("snugboard-edit-bar")) {
  customElements.define("snugboard-edit-bar", EditBar);
}
