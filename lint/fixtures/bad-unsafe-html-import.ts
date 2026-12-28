import { html } from "lit";
import { unsafeHTML } from "lit/directives/unsafe-html.js";

export const bad = (name: string) => html`<p>${unsafeHTML(name)}</p>`;
