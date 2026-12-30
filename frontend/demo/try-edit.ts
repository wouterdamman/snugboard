// The controls to try the edit mode with, in the demo only (`?edit=try`): simple buttons in the place of
// the pencil, which is made in 2.4. A file on demand, so a normal visit does not download it.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import "../src/app/shared.ts";
import { modelOf } from "../src/data/cache.ts";
import { baseStyles, focusStyles } from "../src/design/styles.ts";
import type { Editor } from "../src/edit/editor.ts";
import { withRoomHidden, withRoomsOrder } from "../src/edit/layers.ts";
import type { HomeSnapshot, SettingsLayer } from "../src/home/types.ts";
import type { DemoLanguage } from "./types.ts";

const EN = {
  intro: "Try to change the dashboard. The pencil comes later, these buttons take its place.",
  forMe: "Change my dashboard",
  forAll: "Change it for everybody",
  wait: "One moment",
  preview: "The rooms below are a preview. Nothing is saved before Done.",
  turn: "Turn the order around",
  hideFirst: "Hide the first room",
  show: "Show every room",
  toAll: "Do this for everybody",
  toMe: "Do this only for me",
};
const NL: typeof EN = {
  intro:
    "Probeer het dashboard aan te passen. Het potlood komt later, deze knoppen zijn er zolang voor.",
  forMe: "Mijn dashboard aanpassen",
  forAll: "Voor iedereen aanpassen",
  wait: "Een moment",
  preview: "De kamers hieronder zijn een voorbeeld. Er wordt niets opgeslagen voor Klaar.",
  turn: "Volgorde omdraaien",
  hideFirst: "Eerste kamer verbergen",
  show: "Alle kamers tonen",
  toAll: "Dit voor iedereen doen",
  toMe: "Dit alleen voor mij doen",
};

export class TryEdit extends LitElement {
  static override properties = {
    home: { attribute: false },
    editor: { attribute: false, hasChanged: () => true },
    begin: { attribute: false },
    language: {},
  };

  declare home: HomeSnapshot | undefined;
  declare editor: Editor | null;
  declare begin: (layer: SettingsLayer) => void;
  declare language: DemoLanguage;

  static override styles = [
    baseStyles,
    focusStyles,
    css`
      :host {
        display: block;
      }
      p {
        margin: var(--sb-space-3) 0 0;
        font-size: var(--sb-font-size-body);
        color: var(--sb-text-secondary);
      }
      button {
        min-height: var(--sb-height-control);
        margin: var(--sb-space-2) var(--sb-space-2) 0 0;
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
        font: inherit;
        font-size: var(--sb-font-size-body);
        cursor: pointer;
      }
    `,
  ];

  /** The rooms as they stand on the page now. */
  private rooms(): string[] {
    const { home, editor } = this;
    if (home === undefined || home.freshness === "loading" || editor === null) return [];
    const floors = modelOf(editor.preview(home)).floors;
    return floors.reduce<string[]>((all, floor) => all.concat(floor.roomIds), []);
  }

  private hideRoom(id: string | undefined): void {
    if (id !== undefined)
      this.editor?.change((settings, below) => withRoomHidden(settings, below, id, true));
  }

  private showAll(): void {
    const ids = Array.from(this.home?.areas.keys() ?? []);
    this.editor?.change((settings, below) =>
      ids.reduce((layer, id) => withRoomHidden(layer, below, id, false), settings),
    );
  }

  protected override render(): TemplateResult {
    const t = this.language === "nl" ? NL : EN;
    const editor = this.editor;
    if (editor === null)
      return html`<p>${t.intro}</p>
        <button type="button" class="start-user" @click=${() => this.begin("user")}>${t.forMe}</button>
        <button type="button" class="start-house" @click=${() => this.begin("house")}>${t.forAll}</button>`;
    if (editor.phase !== "editing") return html`<p>${t.wait}</p>`;
    const rooms = this.rooms();
    const other = editor.layer === "user" ? "house" : "user";
    return html`<p>${t.preview}</p>
      <button type="button" class="turn" @click=${() =>
        editor.change((settings) => withRoomsOrder(settings, rooms.slice().reverse()))}
      >${t.turn}</button>
      <button type="button" class="hide" @click=${() => this.hideRoom(rooms[0])}>${t.hideFirst}</button>
      <button type="button" class="show" @click=${() => this.showAll()}>${t.show}</button>
      ${
        other === "house" && !editor.mayEditHouse
          ? nothing
          : html`<button type="button" class="other" @click=${() => editor.setLayer(other)}>${
              other === "house" ? t.toAll : t.toMe
            }</button>`
      }`;
  }
}

if (!customElements.get("snugboard-demo-try-edit")) {
  customElements.define("snugboard-demo-try-edit", TryEdit);
}
