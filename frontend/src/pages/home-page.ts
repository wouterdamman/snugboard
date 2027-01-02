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
// So that the build keeps what a file on demand shares with the first load in one file.
import "../app/shared-first.ts";
import { loadPart } from "../app/load-part.ts";
import { modelOf } from "../data/cache.ts";
import { securitySummary } from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { phoneStyles } from "../design/home-styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language } from "../i18n/messages.ts";
import { securityLineWords } from "../i18n/security-line.ts";
import { firstIcon } from "../icons/first.ts";
import "../layout/grid.ts";
import type { ScreenType } from "../layout/screen.ts";
import { floorHeading } from "./heading.ts";
import type { HomeLine } from "./home-line.ts";

export interface HomePageInput {
  readonly home: HomeSnapshot | undefined;
  readonly source: HomeSource | undefined;
  readonly language: Language;
  readonly screen: ScreenType;
  /** There is room for so many columns (contract 3.2). */
  readonly columns: 1 | 2 | 3;
  /** Lamps has no place in the bar, so it has a line here (decision 0059). */
  readonly lamps?: boolean;
  readonly go: (address: Address) => void;
  /** For the controls of the block: the one dialog of the panel. */
  readonly dialog: CardContext["dialog"];
  /** Draw the page again: a file did not arrive. */
  readonly redraw: () => void;
  /** Ask for all the files of a part at once. */
  readonly preload: (part: string) => void;
  /** The invitation to the setup, for who was not asked yet. */
  readonly invite: unknown;
  /** The buttons of the page: for a Home with modules, which has them beside its greeting. */
  readonly menu: () => unknown;
  readonly tools: () => unknown;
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
  if (s.open.length) rest.push(named(t.openNames, s.open));
  // floor-ok: silent is our own list, not a browser API
  if (s.silent.length) rest.push(t.silent(s.silent.length));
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

/** A line that few homes have: only those fetch the file that draws it. */
function line(kind: HomeLine["kind"], input: HomePageInput): TemplateResult {
  void import("./home-line.ts").catch(() => undefined);
  return html`<snugboard-home-line role=${kind === "lost" ? "status" : nothing} kind=${kind} .input=${input}></snugboard-home-line>`;
}

type Modules = typeof import("../modules/arrange.ts");
/** The file that puts the modules in their places, or why it is not here. */
let modules: Modules | "asked" | "missing" | undefined;
const importModules = () => import("../modules/arrange.ts");
/** The rooms wait so long for the file, which comes together with the first data. Then they go first. */
const HOLD_MS = 3000;

/** The modules that somebody turned on (contract 3.2). Only such a home fetches them, as soon as it is known. */
function modulesOf({ home, redraw, preload }: HomePageInput): typeof modules {
  if (!home?.settings?.modules) return undefined;
  if (modules === undefined) {
    modules = "asked";
    preload("extras");
    const right = (file: Modules) => {
      modules = file;
      return true;
    };
    void loadPart(importModules, right, HOLD_MS, { onLate: redraw }).then((result) => {
      if (result !== "ready") modules = "missing";
      redraw();
    });
  }
  return modules;
}

/**
 * A Home with modules has no title of the page on the screen: a clock or the greeting stands there (contract 3.2).
 * On a wide screen also while the file is on its way, so that nothing jumps.
 */
export const isBare = (home: HomeSnapshot | undefined, columns: number) =>
  !!home?.settings?.modules &&
  (typeof modules === "object" || (columns > 1 && modules !== "missing"));

/** No word of a name may break in a tile that has half the width of a phone: then each has a row of its own. */
const LONG_WORD = /[^\s-]{15}/;

export function renderHome(input: HomePageInput): TemplateResult {
  const home = input.home;
  const phone = input.screen === "phone";
  const its = modulesOf(input);
  const known = home !== undefined && home.freshness !== "loading";
  // What needs attention never waits for the file of the modules.
  const top = known
    ? html`${securityStrip(modelOf(home), input.language, input.go)}${home.settings?.safetyLost ? line("lost", input) : nothing}`
    : nothing;
  if (!known || its === "asked") {
    const waits = { ...input, home: home && { ...home, freshness: "loading" as const } };
    // No rooms are known yet: loading bars, so the page shows that it waits.
    const bars = Array.from({ length: PLACEHOLDER_TILES }, () => tile(waits, ""));
    return html`${top}<div class=${input.screen}><snugboard-grid class="two" role="list">${bars}</snugboard-grid></div>`;
  }
  const t = firstMessagesFor(input.language).shell;
  const model = modelOf(home);
  const floors = model.floors.filter((floor) => floor.roomIds.length > 0);
  const loose = model.unassigned.length;
  const two = !floors.some(({ roomIds }) =>
    roomIds.some((id) => LONG_WORD.test(model.rooms.get(id)?.name ?? "")),
  );
  const none = floors.length ? nothing : line("rooms", input);
  const lamps = input.lamps ? line("lamps", input) : nothing;
  const rest = loose
    ? html`<button type="button" class="wide loose" @click=${() => input.go({ page: "loose" })}>
          ${t.looseCount(loose)}
        </button>`
    : nothing;
  // Around what the modules draw stands what the page itself says.
  if (typeof its === "object")
    return html`<snugboard-arrange .input=${input}>${input.columns > 1 ? nothing : html`<div slot="menu">${input.menu()}</div><div slot="tools">${input.tools()}</div>`}<div slot="top">${top}</div><div slot="invite">${input.invite}</div><div slot="rest">${none}${lamps}${rest}</div></snugboard-arrange>`;
  return html`${top}${input.invite}${
    its === "missing"
      ? html`<p class="no-rooms">${firstMessagesFor(input.language).load.failed}</p>`
      : nothing
  }${none}
    <snugboard-grid class="floors ${input.screen}" spans=${phone ? nothing : floors.map((floor) => floor.roomIds.length).join()}>${repeat(
      floors,
      (floor) => floor.id,
      (floor) => html`<section data-span=${floor.roomIds.length}>
          <h2 dir="auto">${floorHeading(floor, model, t)}</h2>
          <snugboard-grid class=${two ? "two" : ""} role="list" spans=${phone ? nothing : floor.roomIds.length}>${repeat(floor.roomIds, String, (id) => tile(input, id))}</snugboard-grid>
        </section>`,
    )}</snugboard-grid>
    ${lamps}${rest}`;
}

export const homeStyles = css`
  ${phoneStyles}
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
    border-radius: var(--sb-radius-card);
    font-size: var(--sb-font-size-body);
    text-align: start;
  }
  .strip > :first-child {
    --sb-icon-size: var(--sb-icon-size-large);
    color: var(--sb-attention);
  }
  .strip[data-state="alarm"] {
    --sb-attention: var(--sb-alarm);
    border-color: var(--sb-alarm);
  }
  /* Only an alarm has one. */
  .strip strong {
    color: var(--sb-attention);
  }
  /* Its place, before its file is here: the rooms stay where they are. */
  snugboard-invite {
    display: block;
    min-height: var(--sb-height-tile-tablet);
  }
  snugboard-home-line[kind="lamps"] {
    display: block;
    min-height: calc(var(--sb-height-control) + var(--sb-space-6));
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
