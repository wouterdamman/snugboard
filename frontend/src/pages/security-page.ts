// <snugboard-security-page>: locks, alarm panels, doors, windows, detectors and valves in one place
// (contract 1.9, section 6). The shell draws the title (the page has no h1); this element starts
// with the summary in words, then the groups, each with an h2 and its cards in a grid of lazy cells.
// Nothing here is built from data of the house except the cards, which draw names as text.
//
// The order rule (section 5): cards do not jump while a person looks. The order and the group of
// each item are made when the page opens and when things are added or removed (or when the data
// turns old or live again, which changes what everything is). A thing that starts to need
// attention is said in the summary and marked on its card; it moves on the next opening. One
// exception: an alarm moves to the top at once.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import type { DeliberateDialog } from "../cards/base/deliberate-dialog.ts";
import { noticeStyles, renderNotice } from "../cards/base/notice.ts";
import { type CardContext, renderCard, spanOf } from "../cards/card-for.ts";
import { modelOf } from "../data/cache.ts";
import {
  isLive,
  SECURITY_GROUPS,
  type SecurityGroup,
  type SecurityLevel,
  securityGroupOf,
  securityItems,
  securityLevel,
  securityLine,
  securitySummary,
} from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { baseStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { pageMessagesFor } from "../i18n/messages-pages.ts";
import { type FirstIconName, firstIcon, iconStyles } from "../icons/first.ts";
import "../layout/grid.ts";
import "../layout/lazy-cell.ts";
import type { ScreenType } from "../layout/screen.ts";

type Section = "attention" | SecurityGroup;

const SUMMARY_ICONS: Readonly<Record<string, FirstIconName>> = {
  loading: "loading",
  none: "home",
  alarm: "alarm",
  attention: "attention",
  unsure: "stale",
  calm: "home",
};

/** What comes first inside "needs attention". */
const LEVEL_RANK: Readonly<Record<SecurityLevel, number>> = {
  alarm: 0,
  open: 1,
  silent: 2,
  unsure: 3,
  calm: 4,
};

/** What the page decided when it opened: where each item sits, and in what order. */
interface Frozen {
  readonly live: boolean;
  readonly section: ReadonlyMap<string, Section>;
  readonly index: ReadonlyMap<string, number>;
}

/** A hidden or technical item that is calm is counted, not drawn (threat T33). */
function drawn(item: Item, level: SecurityLevel): boolean {
  const plain = !item.entity.hidden && item.entity.category === null;
  return plain || level !== "calm";
}

function sameIds(frozen: Frozen, items: readonly Item[], live: boolean): boolean {
  if (frozen.live !== live || frozen.index.size !== items.length) return false;
  for (const item of items) if (!frozen.index.has(item.id)) return false;
  return true;
}

function freeze(items: readonly Item[], live: boolean): Frozen {
  const levels = new Map<string, SecurityLevel>();
  for (const item of items) levels.set(item.id, securityLevel(item, live));
  const section = new Map<string, Section>();
  const index = new Map<string, number>();
  const ordered = items.map((item, at) => ({ item, at }));
  // Array.prototype.sort is not stable before Chrome 70: the position breaks every tie.
  ordered.sort((a, b) => {
    const x = LEVEL_RANK[levels.get(a.item.id) ?? "calm"];
    const y = LEVEL_RANK[levels.get(b.item.id) ?? "calm"];
    const attentionA = x < LEVEL_RANK.calm;
    const attentionB = y < LEVEL_RANK.calm;
    if (attentionA && attentionB && x !== y) return x - y;
    return a.at - b.at;
  });
  ordered.forEach(({ item }, at) => {
    index.set(item.id, at);
    const level = levels.get(item.id) ?? "calm";
    section.set(item.id, level === "calm" ? (securityGroupOf(item) ?? "doors") : "attention");
  });
  return { live, section, index };
}

export class SecurityPage extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    dialog: { attribute: false },
    language: {},
    screen: { attribute: false },
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  declare dialog: Pick<DeliberateDialog, "open"> | null;
  declare language: string;
  declare screen: ScreenType;

  private frozen: Frozen | undefined;
  private model: HomeModel | undefined;

  static override styles = [
    baseStyles,
    iconStyles,
    noticeStyles,
    css`
      :host {
        display: block;
      }
      .notice {
        margin: 0 0 var(--sb-space-3);
      }
      .summary {
        display: flex;
        align-items: flex-start;
        margin: 0 0 var(--sb-space-4);
        color: var(--sb-text-primary);
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
        overflow-wrap: anywhere;
      }
      .summary .sb-icon {
        --sb-icon-size: var(--sb-icon-size-large);
        margin-right: var(--sb-space-2);
      }
      .summary[data-state="alarm"] {
        color: var(--sb-alarm);
      }
      .summary[data-state="attention"] {
        color: var(--sb-accent-text);
      }
      .summary[data-state="unsure"],
      .summary[data-state="loading"] {
        color: var(--sb-text-secondary);
      }
      h2 {
        margin: var(--sb-space-6) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
        color: var(--sb-text-secondary);
        overflow-wrap: anywhere;
      }
      p.plain {
        margin: var(--sb-space-2) 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        overflow-wrap: anywhere;
      }
    `,
  ];

  constructor() {
    super();
    this.dialog = null;
    this.language = "en";
    this.screen = "phone";
  }

  /** Makes the order when the page opens, and again only when it has to. */
  protected override willUpdate(_changed: PropertyValues): void {
    const home = this.home;
    if (home === undefined || home.freshness === "loading") {
      this.model = undefined;
      this.frozen = undefined;
      return;
    }
    const model = modelOf(home);
    this.model = model;
    const items = securityItems(model);
    const live = isLive(model);
    if (this.frozen === undefined || !sameIds(this.frozen, items, live)) {
      this.frozen = freeze(items, live);
    }
  }

  private section(items: readonly Item[], frozen: Frozen, live: boolean) {
    const out = new Map<Section, Item[]>();
    let hidden = 0;
    const byIndex = (a: Item, b: Item) =>
      (frozen.index.get(a.id) ?? 0) - (frozen.index.get(b.id) ?? 0);
    for (const item of [...items].sort(byIndex)) {
      const level = securityLevel(item, live);
      if (!drawn(item, level)) {
        hidden += 1;
        continue;
      }
      // An alarm goes to the top at once; everything else stays where the page put it.
      const where: Section =
        level === "alarm" ? "attention" : (frozen.section.get(item.id) ?? "attention");
      const list = out.get(where);
      if (list === undefined) out.set(where, [item]);
      else list.push(item);
    }
    const first = out.get("attention");
    if (first !== undefined) {
      // Alarms first, in the order of the page; the rest as the page left them.
      const alarm = first.filter((item) => securityLevel(item, live) === "alarm");
      out.set("attention", [...alarm, ...first.filter((item) => !alarm.includes(item))]);
    }
    return { out, hidden };
  }

  private group(
    section: Section,
    items: readonly Item[],
    context: CardContext,
    title: string,
  ): TemplateResult {
    const id = `title-${section}`;
    return html`<section data-section=${section}>
      <h2 id=${id}>${title}</h2>
      <snugboard-grid role="list" aria-labelledby=${id}>
        ${repeat(
          items,
          (item) => item.id,
          (item) => html`<snugboard-lazy-cell
            role="listitem"
            data-span=${spanOf(item)}
            .content=${() => renderCard(item, context)}
          ></snugboard-lazy-cell>`,
        )}
      </snugboard-grid>
    </section>`;
  }

  protected override render(): TemplateResult {
    const t = pageMessagesFor(this.language);
    const home = this.home;
    const model = this.model;
    const frozen = this.frozen;
    if (home === undefined || model === undefined || frozen === undefined) {
      return html`<p class="summary" role="status" data-state="loading" aria-busy="true">
        ${firstIcon("loading")}<span>${t.homeSecurity.loading}</span>
      </p>`;
    }
    const summary = securitySummary(model);
    const live = isLive(model);
    const notice =
      home.connection === "offline"
        ? "offline"
        : home.freshness === "stale" || home.connection !== "connected"
          ? "stale"
          : null;
    const context: CardContext = {
      home,
      source: this.source,
      dialog: this.dialog,
      language: this.language,
      now: () => this.source?.serverNow() ?? null,
    };
    const { out, hidden } = this.section(securityItems(model), frozen, live);
    const sections: TemplateResult[] = [];
    const attention = out.get("attention");
    if (attention !== undefined) {
      sections.push(this.group("attention", attention, context, t.security.attention));
    }
    for (const name of SECURITY_GROUPS) {
      const items = out.get(name);
      if (items !== undefined)
        sections.push(this.group(name, items, context, t.security.groups[name]));
    }
    return html`${
      notice === null ? nothing : html`<p class="notice">${renderNotice(notice, this.language)}</p>`
    }
      <p class="summary" role="status" data-state=${summary.state}>
        ${firstIcon(SUMMARY_ICONS[summary.state] ?? "home")}<span>${securityLine(summary, t.homeSecurity)}</span>
      </p>
      ${summary.state === "none" ? html`<p class="plain">${t.security.empty}</p>` : nothing}
      ${sections}
      ${hidden > 0 ? html`<p class="plain">${t.security.hiddenCalm(hidden)}</p>` : nothing}`;
  }
}

if (!customElements.get("snugboard-security-page")) {
  customElements.define("snugboard-security-page", SecurityPage);
}
