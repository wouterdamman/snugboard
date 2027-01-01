// The home: something calm on top that speaks only when a thing needs attention, then the rooms by
// floor in the order of Home Assistant (contract 1.9, section 4). A template and not an element: it
// is the first screen, and the shell draws it. Every room keeps its own tile when the order
// changes (`repeat`, and `keep-place.ts` for the finger and the focus). Every name is hostile input
// and goes in as text.
import { css, html, nothing, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import type { CardContext } from "../cards/card-for.ts";
import "../cards/room-tile.ts";
import type { Address } from "../app/address.ts";
import { loadPart } from "../app/load-part.ts";
import { modelOf } from "../data/cache.ts";
import { meaning } from "../data/meaning.ts";
import { securitySummary } from "../data/security.ts";
import { merged } from "../data/settings.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { waitStyles } from "../design/wait-styles.ts";
import type { EntityState, HomeSnapshot, HomeSource } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language } from "../i18n/messages.ts";
import { securityLineWords } from "../i18n/security-line.ts";
import { firstIcon } from "../icons/first.ts";
import "../layout/grid.ts";
import type { ScreenType } from "../layout/screen.ts";
import { floorHeading } from "./heading.ts";

export interface HomePageInput {
  readonly home: HomeSnapshot | undefined;
  readonly source: HomeSource | undefined;
  readonly language: Language;
  readonly screen: ScreenType;
  readonly go: (address: Address) => void;
  /** For the controls of the block: the one dialog of the panel. */
  readonly dialog: CardContext["dialog"];
  /** Draw the page again: a file did not arrive. */
  readonly redraw: () => void;
}

/** Rooms shown as loading bars while the first data has not arrived. */
const PLACEHOLDER_TILES = 6;

function tile(input: HomePageInput, areaId: string): TemplateResult {
  return html`<div role="listitem">
    <snugboard-room-tile
      .home=${input.home}
      .source=${input.source}
      area-id=${areaId}
      language=${input.language}
      ?compact=${input.screen === "phone"}
    ></snugboard-room-tile>
  </div>`;
}

/** How many names a line shows. The rest is a number, so a line never fills the screen. */
const NAMES = 3;

function named(label: string, items: readonly Item[]): string {
  const more = items.length - NAMES;
  const names = items.slice(0, NAMES).map((item) => item.name);
  return `${label}: ${names.join(", ")}${more > 0 ? ` +${more}` : ""}`;
}

/** The calm line on top: nothing at all when nothing needs attention, else what does. */
export function securityStrip(
  model: HomeModel,
  language: Language,
  /** Null: the line says it and leads nowhere. */
  go: HomePageInput["go"] | null,
): TemplateResult {
  const s = securitySummary(model);
  const t = securityLineWords(language);
  const rest: string[] = [];
  if (s.open.length > 0) rest.push(named(t.openNames, s.open));
  // floor-ok: silent is our own list, not a browser API
  if (s.silent.length > 0) rest.push(t.silent(s.silent.length));
  // One live region that is always there, so a screen reader hears it when it starts to speak.
  if (s.alarm.length + rest.length === 0) return html`<div role="status"></div>`;
  const line = html`${firstIcon(s.state === "alarm" ? "alarm" : "attention")}<span class="strip-text"
      >${s.alarm.length > 0 ? html`<strong>${named(t.alarmNames, s.alarm)}</strong>` : nothing}${rest.map(
        (text) => html`<span>${text}</span>`,
      )}</span
    >`;
  return html`<div role="status">${
    go === null
      ? html`<div class="strip" data-state=${s.state}>${line}</div>`
      : html`<button
          type="button"
          class="strip"
          data-state=${s.state}
          @click=${() => go({ page: "security" })}
        >${line}${firstIcon("forward")}</button>`
  }</div>`;
}

/** Only a home that lost its safety settings fetches the line that says it. */
function lostLine({ home, language, go }: HomePageInput): TemplateResult | typeof nothing {
  if (!home?.settings?.safetyLost) return nothing;
  void import("./lost-line.ts").catch(() => undefined);
  return html`<snugboard-lost-line
    role="status"
    language=${language}
    ?admin=${home.settings.admin}
    .go=${go}
  ></snugboard-lost-line>`;
}

/** Roughly what `goingOn` in modules/going-on.ts says is going on. Rare things are left out, for the size. */
const GOES = /^(on$|open|closi|play|buff|clean|return|heati|preh|cooli|dryi)/;

/**
 * Room of about the size that the block will have, so the rooms do not move when its file arrives
 * (contract 3.2, section 7). It only counts, and shows nothing of what it reads. The layers are hostile:
 * another shape than ours ends in the catch, and gives no room. The file reads the options as it should.
 */
function waiting(model: HomeModel, layers: readonly unknown[]): TemplateResult | typeof nothing {
  try {
    const greeting = merged(layers, "greeting");
    const summary = merged(layers, "summary");
    const now = merged(layers, "now");
    const controls = merged(layers, "controls");
    const items = Array.from(model.items.values());
    let rows = now.lamps && items.some((i) => i.kind === "light" && meaning(i) === "on") ? 1 : 0;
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
        rows += 1;
    }
    if (!now.on) rows = unknown = 0;
    // The parts of modules/block.ts: the greeting and its weather, the tiles, the heading of Now, its rows and
    // the line under it. Their sizes are in design/wait-styles.ts.
    const bars = (count: number) => Array(count).fill(html`<p></p>`);
    return html`${
      greeting.on
        ? html`<p class="first"></p>${(greeting.weather || "")[0] ? html`<br />` : nothing}`
        : nothing
    }${
      summary.on
        ? html`<div class="cells">${bars(
            2 +
              (items.some((i) => i.kind === "media") ? 1 : 0) +
              ((summary.energy || "")[0] ? 1 : 0),
          )}</div>`
        : nothing
    }${bars(rows + unknown ? 1 : 0)}<div>${bars(Math.min(rows, 7))}</div>${unknown ? html`<br /><br />` : nothing}${
      controls.on ? html`${bars(1)}<div>${bars(controls.items.length)}</div>` : nothing
    }`;
  } catch {
    return nothing;
  }
}

let blockMissing = false;
const importBlock = () => import("../modules/block.ts");

/**
 * The modules that somebody turned on, above the rooms (contract 3.2). Only such a home fetches them. When
 * the file does not arrive the rooms are there all the same.
 */
function block(input: HomePageInput, model?: HomeModel): TemplateResult | typeof nothing {
  const layers = input.home?.settings?.modules;
  if (!layers) return nothing;
  if (!blockMissing)
    void loadPart(importBlock, () => true).then((result) => {
      if (result === "ready") return;
      blockMissing = true;
      input.redraw();
    });
  // What stands inside shows only while the element does not exist. `.wait` goes away only when the file
  // does not come: then the rooms move, and the shell takes no press for a moment.
  return html`<snugboard-block .input=${input}>${
    blockMissing
      ? firstMessagesFor(input.language).load.failed
      : html`<div class="wait ${input.screen}">${model && !customElements.get("snugboard-block") ? waiting(model, layers) : nothing}</div>`
  }</snugboard-block>`;
}

export function renderHome(input: HomePageInput): TemplateResult {
  const home = input.home;
  if (home === undefined || home.freshness === "loading") {
    // No rooms are known yet: loading bars, so the page shows that it waits.
    const bars = Array.from({ length: PLACEHOLDER_TILES }, () => tile(input, ""));
    return html`${block(input)}<snugboard-grid role="list">${bars}</snugboard-grid>`;
  }
  const t = firstMessagesFor(input.language).shell;
  const model = modelOf(home);
  const floors = model.floors.filter((floor) => floor.roomIds.length > 0);
  const loose = model.unassigned.length;
  return html`${securityStrip(model, input.language, input.go)}${lostLine(input)}${block(input, model)}
    ${
      floors.length === 0
        ? model.rooms.size > 0
          ? html`<p class="no-rooms">${t.allHidden}</p>`
          : html`<p class="no-rooms">${t.noRooms}</p><p class="no-rooms">${t.noRoomsHelp}</p>`
        : nothing
    }
    <snugboard-grid class="floors" spans=${floors.map((floor) => floor.roomIds.length).join()}>${repeat(
      floors,
      (floor) => floor.id,
      (floor) => html`<section data-span=${floor.roomIds.length}>
          <h2 dir="auto">${floorHeading(floor, model, t)}</h2>
          <snugboard-grid role="list" spans=${floor.roomIds.length}>${repeat(floor.roomIds, String, (id) => tile(input, id))}</snugboard-grid>
        </section>`,
    )}</snugboard-grid>
    ${
      loose === 0
        ? nothing
        : html`<button type="button" class="wide loose" @click=${() => input.go({ page: "loose" })}>
          ${t.looseCount(loose)}
        </button>`
    }`;
}

export const homeStyles = css`
  ${waitStyles}
  h2 {
    margin: var(--sb-space-6) 0 var(--sb-space-2);
    font-size: var(--sb-font-size-label);
    font-weight: var(--sb-font-weight-strong);
    letter-spacing: var(--sb-tracking-label);
    text-transform: uppercase;
    color: var(--sb-text-secondary);
    overflow-wrap: anywhere;
  }
  /*
   * Floors share a row when they fit (decision 0023). A floor is as many columns wide as it has
   * rooms, on the columns that the tiles of the whole page have, so no tile changes its size. A
   * floor that shares a row has one row of tiles: a longer heading grows upwards and the tiles stay in line.
   */
  .floors {
    grid-row-gap: 0;
  }
  .floors > section {
    grid-template-rows: 1fr auto;
  }
  .floors h2 {
    align-self: end;
  }
  /* Where floors can stand next to each other, a line shows which rooms belong to the heading. */
  .floors[data-columns] h2 {
    padding-bottom: var(--sb-space-1);
    border-bottom: var(--sb-line-hairline) solid var(--sb-line);
  }
  snugboard-block {
    display: block;
    font-size: var(--sb-font-size-body);
  }
  .no-rooms {
    margin: var(--sb-space-2) 0;
    font-size: var(--sb-font-size-body);
  }
  .strip {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: var(--sb-height-row);
    margin: var(--sb-space-1) 0 0;
    padding: var(--sb-space-2) var(--sb-space-4);
    background: var(--sb-surface-card);
    border: var(--sb-line-hairline) solid var(--sb-line);
    border-radius: var(--sb-radius-control);
    font-size: var(--sb-font-size-body);
    text-align: start;
  }
  .strip > .sb-icon:first-child {
    --sb-icon-size: var(--sb-icon-size-large);
    color: var(--sb-attention);
  }
  .strip[data-state="alarm"] {
    border-color: var(--sb-alarm);
  }
  .strip[data-state="alarm"] strong,
  .strip[data-state="alarm"] > .sb-icon:first-child {
    color: var(--sb-alarm);
  }
  .strip-text > * {
    display: block;
  }
  .strip-text {
    flex: 1 1 0;
    min-width: 0;
    margin: 0 var(--sb-space-3);
    overflow-wrap: anywhere;
  }
`;
