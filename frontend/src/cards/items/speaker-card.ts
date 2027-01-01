// The card of speakers that play together, or of one that can (docs/contracts/3.3c-media.md). It is the media card of
// the speaker that starts the group, with one slider for the whole group and, on the Media page, a list of the speakers
// that can play along. It only draws the group that Home Assistant reports: after a press a switch waits for that.
// Names are hostile input. The buttons, the cover and every state of the card itself come from the base.
import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { hasFeature } from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import { MEDIA_FEATURES, volumeOf } from "../../data/media.ts";
import type { Item } from "../../data/types.ts";
import { belongTogether } from "../../home/speaker-check.ts";
import { languageOf } from "../../i18n/first.ts";
import { messagesFor } from "../../i18n/index.ts";
import { icon } from "../../icons/icons.ts";
import { MEDIA_WORDS, type MediaWords } from "../../modules/media-words.ts";
import { canJoin, type Group, groupsOf } from "../../modules/speakers.ts";
import { renderName } from "../base/text.ts";
import { GroupCard } from "./group-card.ts";

/** So long a switch waits for Home Assistant to report the change. */
const CHANGE_MS = 10_000;
const PLAYS: readonly string[] = ["playing", "paused", "buffering"];

/** Whether the group gets the large card: more than one, or one that plays and that another one can join. */
export const isLarge = ({ leader, members }: Group, speakers: readonly Item[]): boolean =>
  members.length > 1 ||
  (leader.report === "live" &&
    PLAYS.includes(meaning(leader)) &&
    speakers.some((other) => canJoin(leader, other)));

export class SpeakerCard extends GroupCard {
  static override properties = {
    ...GroupCard.properties,
    large: { type: Boolean, reflect: true },
    open: { state: true },
    waiting: { state: true },
  };

  declare large: boolean;
  /** The list of a small card is open. */
  declare private open: boolean;
  /** The speakers that were asked to join (true) or to leave (false), until that is reported. */
  declare private waiting: ReadonlyMap<string, boolean>;
  private readonly waits = new Set<ReturnType<typeof setTimeout>>();

  constructor() {
    super();
    this.large = false;
    this.open = false;
    this.waiting = new Map();
  }

  static override styles = [
    ...GroupCard.styles,
    css`
      :host([list]) .card {
        display: flex;
      }
      :host([large]) .controls {
        display: flex;
        flex-wrap: wrap;
        margin: calc(var(--sb-space-3) * -1) calc(var(--sb-space-6) * -1) 0 0;
      }
      :host([large]) .controls > * {
        box-sizing: border-box;
        flex: 1 1 calc(var(--sb-height-row-large) * 4.5 * var(--sb-scale, 1));
        min-width: 0;
        max-width: 100%;
        margin-top: var(--sb-space-3);
        padding-right: var(--sb-space-6);
      }
      :host([large]) .now {
        display: block;
      }
      :host([large]) .cover {
        display: block;
        width: 100%;
        height: calc(var(--sb-height-row-large) * 3);
        margin: 0 0 var(--sb-space-3);
      }
      /* Previous and next at the sides of play or pause, which stands out. */
      :host([large]) .buttons-compact {
        justify-content: center;
      }
      :host([large]) .buttons-compact > .btn {
        flex: none;
      }
      :host([large]) .buttons-compact > [aria-disabled="false"]:not(:first-child):not(:last-child) {
        min-width: calc(var(--sb-height-row-large) * 1.5);
        background: var(--sb-accent);
        color: var(--sb-on-accent);
      }
      .heading {
        margin: 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
      }
      .speaker {
        padding: var(--sb-space-2) 0 var(--sb-space-3);
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
      .speaker:first-child {
        border-top: 0;
      }
      .speaker > .line > .name {
        padding: 0 var(--sb-space-2) 0 0;
      }
      .right {
        display: flex;
        flex: 0 1 auto;
        align-items: center;
        min-width: 0;
        margin-left: auto;
      }
      .right > .soft {
        margin: 0;
        text-align: end;
      }
      .unfold > .sb-icon {
        margin-left: var(--sb-space-1);
        transform: rotate(90deg);
      }
      .unfold[aria-expanded="true"] > .sb-icon {
        transform: rotate(-90deg);
      }
    `,
  ];

  protected override get small(): boolean {
    return !this.large;
  }

  private get words(): MediaWords {
    return MEDIA_WORDS[languageOf(this.language)];
  }

  protected override willUpdate(changed: PropertyValues): void {
    const before = this.group;
    super.willUpdate(changed);
    // Nothing goes away under a hand: a group that ends here stays unfolded.
    if (changed.get("large") === true && this.shadowRoot?.activeElement != null) this.open = true;
    if (!changed.has("home") || before === undefined || this.group === undefined) return;
    const now = new Set(this.group.members.map(({ id }) => id));
    const left = Array.from(this.waiting).filter(([id, joins]) => now.has(id) !== joins);
    if (left.length !== this.waiting.size) this.waiting = new Map(left);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const timer of Array.from(this.waits)) clearTimeout(timer);
    this.waits.clear();
    this.waiting = new Map();
  }

  /** Gives the focus to the switch of a speaker, when its own card is gone. */
  focusSpeaker(id: string): boolean {
    const row = Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".speaker")).find(
      (one) => one.dataset.id === id,
    );
    const target = row?.querySelector<HTMLElement>("button");
    target?.focus({ preventScroll: true });
    return target != null;
  }

  // ---- The speakers ----

  private async turn(item: Item, joins: boolean, event: Event): Promise<void> {
    const leader = this.group?.leader;
    if (leader === undefined || this.waiting.has(item.id)) return;
    this.waiting = new Map([...Array.from(this.waiting), [item.id, joins] as const]);
    const stop = () => {
      if (this.waiting.get(item.id) !== joins) return false;
      this.waiting = new Map(Array.from(this.waiting).filter(([id]) => id !== item.id));
      return true;
    };
    const result = joins
      ? await this.one(item, "join", { group_members: [item.id] }, event, leader)
      : await this.one(item, "unjoin", undefined, event);
    if (result !== "done") {
      stop();
      return;
    }
    const timer = setTimeout(() => {
      this.waits.delete(timer);
      if (stop()) this.tell(item.name, `\u2013 ${this.words.noChange}`);
    }, CHANGE_MS);
    this.waits.add(timer);
  }

  private speaker(item: Item, group: Group): TemplateResult {
    const { words: t, draft } = this;
    const member = group.members.includes(item);
    const live = item.report === "live";
    const usable = live && this.home?.freshness === "live" && this.home.connection === "connected";
    const waits = this.waiting.has(item.id);
    const elsewhere = groupsOf(this.speakers).find(
      ({ leader, members }) =>
        members.length > 1 && leader !== group.leader && members.includes(item),
    );
    const other = elsewhere?.members.find((one) => one !== item);
    const says = !live
      ? t.silent
      : waits
        ? messagesFor(this.language).cards.common.sending
        : item === group.leader
          ? group.members.length > 1
            ? t.leads
            : ""
          : member
            ? t.joined
            : other !== undefined
              ? html`${t.withOther} ${renderName(other.name, "")}`
              : meaning(item) === "playing"
                ? t.plays
                : t.apart;
    const volume = volumeOf(item);
    const level = draft?.get(item.id);
    return html`<div class="speaker" role="listitem" data-id=${item.id}>
      <div class="line">${renderName(item.name, "", "name")}<span class="right"><span class="soft">${says}</span>${
        item === group.leader || !live
          ? nothing
          : html`<button
              class="switch"
              type="button"
              role="switch"
              aria-checked=${member ? "true" : "false"}
              aria-label=${t.joins(item.name)}
              aria-disabled=${usable && !waits ? "false" : "true"}
              aria-busy=${waits ? "true" : "false"}
              @click=${(event: Event) => {
                if (usable && !waits) void this.turn(item, !member, event);
              }}
            ><span class="flip"></span></button>`
      }</span></div>
      ${
        !live || !member || group.members.length < 2
          ? nothing
          : volume === null || !hasFeature(item, MEDIA_FEATURES.volumeSet)
            ? html`<p class="soft">${t.noVolume}</p>`
            : html`<div class="level" aria-hidden="true"><span>${t.volume}</span><span>${
                level === undefined ? this.percent(volume) : t.willBe(this.percent(level))
              }</span></div>
              <snugboard-slider
                plain
                label=${t.volumeOf(item.name)}
                .min=${0}
                .max=${100}
                .step=${1}
                .value=${volume}
                .format=${(value: number) => this.percent(value)}
                language=${this.language}
                ?disabled=${!usable}
                @slider-commit=${(event: CustomEvent<{ value: number }>) =>
                  void this.one(
                    item,
                    "volume_set",
                    { volume_level: event.detail.value / 100 },
                    event,
                  )}
              ></snugboard-slider>`
      }
      ${live && member && group.members.length > 1 ? this.sound(item, usable) : nothing}
    </div>`;
  }

  /** The speakers of the page that can play along with this one, and those that do. */
  private speakersList(group: Group): TemplateResult | typeof nothing {
    const { words: t, speakers } = this;
    const { leader, members, others } = group;
    const rows = [
      leader,
      ...speakers.filter(
        (item) =>
          item !== leader && (members.includes(item) || belongTogether(leader.entity, item.entity)),
      ),
    ];
    const outside = others > 0 ? html`<p class="soft">${t.outside(others)}</p>` : nothing;
    if (rows.length < 2) {
      const pairs = speakers.some((one) => speakers.some((other) => canJoin(one, other)));
      return html`${outside}${pairs && others === 0 ? html`<p class="soft">${t.alone}</p>` : nothing}`;
    }
    // One template for both sizes, so that a card that grows under a hand keeps the switch and its focus.
    const head = this.large
      ? html`<h2 class="heading">${t.speakers}</h2>`
      : html`<div class="buttons"><button
          type="button"
          class="btn unfold"
          aria-expanded=${this.open ? "true" : "false"}
          aria-label=${`${t.speakers}: ${leader.name}`}
          @click=${() => {
            this.open = !this.open;
          }}
        ><span class="label">${t.speakers}</span>${icon("forward")}</button></div>`;
    return html`${head}${
      this.large || this.open
        ? html`<div role="list" aria-label=${t.speakers}>${repeat(
            rows,
            ({ id }) => id,
            (item) => this.speaker(item, group),
          )}</div>${outside}`
        : nothing
    }`;
  }

  protected override below(): TemplateResult | typeof nothing {
    return this.group === undefined ? nothing : this.speakersList(this.group);
  }
}

if (!customElements.get("snugboard-speaker-card"))
  customElements.define("snugboard-speaker-card", SpeakerCard);
