// The home: something calm on top that speaks only when a thing needs attention, then the rooms by
// floor in the order of Home Assistant (contract 1.9, section 4). A template and not an element: it
// is the first screen, and the shell draws it. Every name is hostile input and goes in as text.
import { css, html, nothing, type TemplateResult } from "lit";
import "../cards/room-tile.ts";
import type { Address } from "../app/address.ts";
import { modelOf } from "../data/cache.ts";
import { meaning } from "../data/meaning.ts";
import { type SecuritySummary, securitySummary } from "../data/security.ts";
import type { HomeModel } from "../data/types.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { firstMessagesFor } from "../i18n/first.ts";
import type { Language } from "../i18n/messages.ts";
import { firstIcon } from "../icons/first.ts";
import "../layout/grid.ts";
import type { ScreenType } from "../layout/screen.ts";
import { form } from "./form.ts";

export interface HomePageInput {
  readonly home: HomeSnapshot | undefined;
  readonly source: HomeSource | undefined;
  readonly language: Language;
  readonly screen: ScreenType;
  readonly go: (address: Address) => void;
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

const words = {
  en: {
    alarm: "Alarm",
    open: (n: number) => (n === 1 ? "1 open" : `${n} open`),
    silent: (n: number) => (n === 1 ? "1 does not report" : `${n} do not report`),
    calm: "Nothing needs attention",
    unsure: "Not known now",
    none: "Nothing to watch",
    on: (n: number) => (n === 0 ? "All off" : `${n} on`),
  },
  nl: {
    alarm: "Alarm",
    open: (n: number) => `${n} open`,
    silent: (n: number) => (n === 1 ? "1 meldt zich niet" : `${n} melden zich niet`),
    calm: "Niets vraagt aandacht",
    unsure: "Nu niet bekend",
    none: "Niets om te bewaken",
    on: (n: number) => (n === 0 ? "Alles uit" : `${n} aan`),
  },
};

/** What needs attention, in as few words as it takes. The names of an alarm are always there. */
function lines(s: SecuritySummary, language: Language): string[] {
  const t = words[language];
  const out: string[] = [];
  if (s.alarm.length > 0) {
    const names = s.alarm.slice(0, 3).map((i) => i.name);
    const more = s.alarm.length - names.length;
    out.push(`${t.alarm}: ${names.join(", ")}${more > 0 ? ` +${more}` : ""}`);
  }
  if (s.open.length > 0) out.push(t.open(s.open.length));
  if (s.silent.length > 0) out.push(t.silent(s.silent.length));
  return out;
}

function strip(input: HomePageInput, model: HomeModel): TemplateResult {
  const s = securitySummary(model);
  const text = lines(s, input.language);
  // One live region that is always there, so a screen reader hears it when it starts to speak.
  return html`<div role="status">${
    text.length === 0
      ? nothing
      : html`<button
          type="button"
          class="strip"
          data-state=${s.state}
          @click=${() => input.go({ page: "security" })}
        >${firstIcon(s.state === "alarm" ? "alarm" : "attention")}<span class="strip-text" dir="auto"
            >${text.join(" \u00b7 ")}</span
          >${firstIcon("forward")}</button>`
  }</div>`;
}

function summaryRow(input: HomePageInput, model: HomeModel): TemplateResult {
  const t = words[input.language];
  const names = firstMessagesFor(input.language).shell;
  const s = securitySummary(model);
  const shown = [...model.rooms.values()].flatMap((r) => r.items).concat(model.unassigned);
  const lights = shown.filter((i) => i.kind === "light" || i.kind === "light_group");
  const on = lights.filter((i) => meaning(i) === "on").length;
  const temps = [...model.rooms.values()]
    .map((r) => Number.parseFloat(r.temperature?.entity.state?.value ?? ""))
    .filter((n) => Number.isFinite(n));
  const range =
    temps.length === 0
      ? "\u2013"
      : `${Math.min(...temps)}\u00b0 \u2013 ${Math.max(...temps)}\u00b0`;
  const security =
    lines(s, input.language).join(" \u00b7 ") ||
    (s.state === "calm" ? t.calm : s.state === "none" ? t.none : t.unsure);
  const item = (
    page: "lamps" | "climate" | "security",
    icon: "light" | "temperature" | "shield",
    text: string,
    hot = false,
  ) => html`<button
    type="button"
    class="sum"
    ?data-hot=${hot}
    @click=${() => input.go({ page })}
  >${firstIcon(icon)}<span class="sum-text"><span class="sum-name">${names[page]}</span><span
        class="sum-value"
        dir="auto"
        >${text}</span
      ></span></button>`;
  return html`<div class="sums">
    ${item("lamps", "light", t.on(on))}${item("climate", "temperature", range)}${item(
      "security",
      "shield",
      security,
      s.state === "alarm" || s.state === "attention",
    )}
  </div>`;
}

export function renderHome(input: HomePageInput): TemplateResult {
  const home = input.home;
  if (home === undefined || home.freshness === "loading") {
    // No rooms are known yet: loading bars, so the page shows that it waits.
    const bars = Array.from({ length: PLACEHOLDER_TILES }, () => tile(input, ""));
    return html`<snugboard-grid role="list">${bars}</snugboard-grid>`;
  }
  const t = firstMessagesFor(input.language).shell;
  const model = modelOf(home);
  const floors = model.floors.filter((floor) => floor.roomIds.length > 0);
  const loose = model.unassigned.length;
  return html`<div class="home-${form.home}">
    ${form.home === "b" ? summaryRow(input, model) : strip(input, model)}
    ${
      floors.length === 0
        ? html`<p class="no-rooms">${t.noRooms}</p><p class="no-rooms">${t.noRoomsHelp}</p>`
        : nothing
    }
    <div class="floors">
      ${floors.map(
        (floor) => html`<section>
          <h2 dir="auto">${floor.name || (floors.length === 1 ? t.rooms : t.otherRooms)}</h2>
          <snugboard-grid role="list">${floor.roomIds.map((id) => tile(input, id))}</snugboard-grid>
        </section>`,
      )}
    </div>
    ${
      loose === 0
        ? nothing
        : html`<button type="button" class="wide loose" @click=${() => input.go({ page: "loose" })}>
          ${t.looseCount(loose)}
        </button>`
    }
  </div>`;
}

export const homeStyles = css`
  h2 {
    margin: var(--sb-space-6) 0 var(--sb-space-2);
    font-size: var(--sb-font-size-label);
    font-weight: var(--sb-font-weight-strong);
    letter-spacing: var(--sb-tracking-label);
    text-transform: uppercase;
    color: var(--sb-text-secondary);
    overflow-wrap: anywhere;
  }
  section:first-child h2 {
    margin-top: var(--sb-space-3);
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
    margin: var(--sb-space-1) 0 var(--sb-space-2);
    padding: var(--sb-space-2) var(--sb-space-4);
    background: var(--sb-surface-card);
    border: var(--sb-line-hairline) solid var(--sb-line);
    border-radius: var(--sb-radius-control);
    font-size: var(--sb-font-size-body);
    text-align: start;
  }
  .strip[data-state="alarm"] {
    border: var(--sb-line-strong) solid var(--sb-state-alarm-accent, currentColor);
    font-weight: var(--sb-font-weight-strong);
  }
  .strip-text {
    flex: 1 1 0;
    min-width: 0;
    margin: 0 var(--sb-space-3);
    overflow-wrap: anywhere;
  }
  .sums {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(calc(var(--sb-height-tile-tablet) * 1.5), 1fr));
    grid-gap: var(--sb-space-3);
    margin-bottom: var(--sb-space-3);
  }
  .sum {
    display: flex;
    align-items: center;
    min-height: var(--sb-height-row-large);
    padding: var(--sb-space-2) var(--sb-space-4);
    background: var(--sb-surface-card);
    border: var(--sb-line-hairline) solid var(--sb-line);
    border-radius: var(--sb-radius-card);
    text-align: start;
  }
  .sum[data-hot] {
    border-color: currentColor;
  }
  .sum-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
    margin-left: var(--sb-space-3);
    overflow-wrap: anywhere;
  }
  .sum-name {
    font-size: var(--sb-font-size-meta);
    color: var(--sb-text-secondary);
  }
  .sum-value {
    font-size: var(--sb-font-size-body);
    font-weight: var(--sb-font-weight-strong);
  }
  .home-c .floors {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(calc(var(--sb-height-tile-tablet) * 2.6), 1fr));
    grid-gap: 0 var(--sb-space-6);
  }
  .home-c .floors h2 {
    margin-top: var(--sb-space-4);
  }
`;
