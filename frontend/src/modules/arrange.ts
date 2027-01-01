// <snugboard-arrange>: where the modules stand on Home (docs/contracts/3.2-modules.md, sections 3a and 7), around
// what the page itself draws: the line of what needs attention (the slot "top") and the rooms. A small file,
// which comes before the rooms do. What the modules show is in modules/block.ts.
import { html, LitElement, nothing, type TemplateResult } from "lit";
import "../app/shared-first.ts";
import { loadPart } from "../app/load-part.ts";
import { modelOf } from "../data/cache.ts";
import { meaning } from "../data/meaning.ts";
import { securitySummary } from "../data/security.ts";
import { merged } from "../data/settings.ts";
import type { HomeModel } from "../data/types.ts";
import { arrangeStyles } from "../design/arrange-styles.ts";
import { baseStyles } from "../design/styles.ts";
import type { EntityState } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { HomePageInput } from "../pages/home-page.ts";
import { MOVED_MS } from "../pages/keep-place.ts";
import { greetingOf } from "./greeting.ts";

/** What an element of the block can draw: modules/block.ts. */
export type BlockPart = "line" | "clock" | "summary" | "now" | "controls";

/** The greeting in the place of the title "Home", or null. */
export function greetingOn({
  home,
  source,
  language,
}: Pick<HomePageInput, "home" | "source" | "language">): string | null {
  if (merged(home?.settings?.modules ?? [], "greeting").on !== true) return null;
  // floor-ok: serverNow is our own HomeSource method, not the browser one
  return greetingOf(language, source?.serverNow() ?? null, home?.timeZone);
}

/** Roughly what `goingOn` in modules/going-on.ts says is going on. Rare things are left out, for the size. */
const GOES = /^(on$|open|closi|play|buff|clean|return|heati|preh|cooli|dryi)/;

/**
 * Room of about the size that the block will have, so the rooms do not move when its file arrives
 * (contract 3.2, section 7). It only counts, and shows nothing of what it reads. The layers are hostile:
 * another shape than ours ends in the catch, and gives no room. The file reads the options as it should.
 */
function waiting(
  model: HomeModel,
  layers: readonly unknown[],
  parts: readonly BlockPart[],
  phone: boolean,
): TemplateResult | typeof nothing {
  try {
    // Beside the rooms nothing that comes late moves them.
    if (parts.includes("clock")) return nothing;
    if (parts.includes("line")) return html`<p class="line"></p>`;
    const summary = merged(layers, "summary");
    const now = merged(layers, "now");
    const controls = merged(layers, "controls");
    const items = Array.from(model.items.values());
    const names: unknown[] = [];
    let unknown = 0;
    for (const key of Object.keys(merged(layers, "now", "rows"))) {
      const row = merged(layers, "now", "rows", key);
      const item = model.items.get(row.entity);
      if (row.hidden) continue;
      if (item === undefined || item.report !== "live") {
        unknown = 1;
        continue;
      }
      // A text next to a number compares as a number, and as nothing when it is none.
      const { value, attributes } = item.entity.state as EntityState;
      if (
        (row.is || [value]).includes(value) &&
        !(row.is_not || []).includes(value) &&
        !(value <= row.above || value >= row.below) &&
        (row.is ||
          row.is_not ||
          "above" in row ||
          "below" in row ||
          GOES.test((attributes.get("hvac_action") || value) as string))
      )
        names.push(row.title || item.name);
    }
    if (now.lamps && items.some((i) => i.kind === "light" && meaning(i) === "on")) names.push("-");
    if (!now.on || !parts.includes("now")) names.length = unknown = 0;
    // The parts of modules/block.ts: the tiles, the heading of Now, its cards with their names, the line under
    // it, and the controls. Their sizes are in design/arrange-styles.ts.
    const bars = (count: number) => Array(count).fill(html`<p></p>`);
    return html`${
      summary.on
        ? html`<div class="cells">${bars(
            2 +
              (items.some((i) => i.kind === "media") ? 1 : 0) +
              ((summary.energy || "")[0] ? 1 : 0),
          )}</div>`
        : nothing
    }${bars(names.length + unknown ? 1 : 0)}<div class=${phone ? "pairs" : "pairs roomy"}>${names
      .slice(0, 6)
      .map(
        (name) => html`<p><small>${name}</small>-</p>`,
      )}</div>${bars(names[6] === undefined ? 0 : 1)}${unknown ? html`<p class="said"></p>` : nothing}${
      controls.on
        ? html`${bars(1)}<div class="lines">${bars(controls.items.length)}</div>`
        : nothing
    }`;
  } catch {
    return nothing;
  }
}

let blockMissing = false;
const importBlock = () => import("./block.ts");

/**
 * One column: the date and the clock, the line of what needs attention, the modules and the rooms. Two
 * columns only when there is a clock and a Now to fill the first one. That follows the settings and not
 * what goes on, so the rooms stay in place.
 */
export class Arrange extends LitElement {
  static override properties = { input: { attribute: false }, missing: { state: true } };

  declare input: HomePageInput | undefined;
  declare private missing: boolean;

  constructor() {
    super();
    this.missing = blockMissing;
  }

  static override styles = [baseStyles, arrangeStyles];

  override connectedCallback(): void {
    super.connectedCallback();
    if (blockMissing) return;
    void loadPart(importBlock, () => true).then((result) => {
      blockMissing = result !== "ready";
      if (!blockMissing) return;
      this.missing = true;
      this.hold();
    });
  }

  /** The rooms move: a finger on its way to one must not open another (decision 0024). */
  private hold(): void {
    const style = this.querySelector<HTMLElement>(".floors")?.style;
    if (!style) return;
    const press = (events: string) => {
      style.pointerEvents = events;
      style.setProperty("--press", events);
    };
    press("none");
    setTimeout(() => press(""), MOVED_MS);
  }

  private block(
    input: HomePageInput,
    model: HomeModel | undefined,
    parts: readonly BlockPart[],
  ): TemplateResult {
    // What stands inside shows only while the element does not exist. `.wait` goes away only when the
    // file does not come.
    return html`<snugboard-block .input=${{ ...input, parts }}>${
      this.missing
        ? parts.includes("summary")
          ? firstMessagesFor(input.language).load.failed
          : nothing
        : html`<div class="wait ${input.screen}" aria-hidden="true">${model && !customElements.get("snugboard-block") ? waiting(model, input.home?.settings?.modules ?? [], parts, input.screen === "phone") : nothing}</div>`
    }</snugboard-block>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { input } = this;
    if (input === undefined) return nothing;
    const { home } = input;
    const model = home === undefined || home.freshness === "loading" ? undefined : modelOf(home);
    const layers = home?.settings?.modules ?? [];
    const now = merged(layers, "now");
    const hello = merged(layers, "greeting").on === true;
    const two =
      input.wide &&
      hello &&
      now.on === true &&
      (now.lamps === true || Object.keys(Object(now.rows)).length > 0);
    const alarm = model !== undefined && securitySummary(model).state === "alarm";
    return html`<div class="on-top" ?data-alarm=${alarm}><slot name="top"></slot>${
      hello && !two ? this.block(input, model, ["line"]) : nothing
    }</div>
      <div class=${two ? "columns" : ""}>
        ${two ? html`<div class="left">${this.block(input, model, ["clock", "now"])}</div>` : nothing}
        <div class="main">${this.block(input, model, two ? ["summary", "controls"] : ["summary", "now", "controls"])}<slot></slot></div>
      </div>`;
  }
}

if (!customElements.get("snugboard-arrange")) customElements.define("snugboard-arrange", Arrange);
