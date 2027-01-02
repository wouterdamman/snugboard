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
import { coverSize } from "../../design/media-styles.ts";
import { belongTogether } from "../../home/speaker-check.ts";
import { languageOf } from "../../i18n/first.ts";
import { messagesFor } from "../../i18n/index.ts";
import { icon } from "../../icons/icons.ts";
import { MEDIA_WORDS, type MediaWords } from "../../modules/media-words.ts";
import { canJoin, type Group, groupsOf } from "../../modules/speakers.ts";
import { type ButtonSpec, renderButton } from "../base/controls.ts";
import type { Face } from "../base/item-card.ts";
import { renderName } from "../base/text.ts";
import { GroupCard, restOn } from "./group-card.ts";

/** So long a switch waits for Home Assistant to report the change. */
const CHANGE_MS = 10_000;
const PLAYS: readonly string[] = ["playing", "paused", "buffering"];

/** Whether the group gets the large card: more than one, or one that plays and that another one can join. */
export const isLarge = ({ leader, members }: Group, speakers: readonly Item[]): boolean =>
  members.length > 1 ||
  (leader.report === "live" &&
    PLAYS.includes(meaning(leader)) &&
    speakers.some((other) => canJoin(leader, other)));

export interface Held {
  readonly id: string;
  readonly turns: boolean;
}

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
  /** It had the focus before the page gave it another place, which takes the focus away. */
  private used = false;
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
      /* A square at the left, over the sign that is there without a cover. Beside it what plays and the buttons. */
      :host([large]) .side {
        --cover: calc(var(--sb-height-row-large) * 1.5);
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        grid-template-rows: 1fr auto auto auto 1fr;
        align-self: start;
      }
      .side > snugboard-slider,
      .side > .soft {
        grid-column: 1 / -1;
      }
      ${coverSize}
      :host([large]) .now {
        display: contents;
      }
      :host([large]) .cover {
        grid-area: 1 / 1 / 6 / 2;
        align-self: center;
        width: var(--cover);
        height: var(--cover);
      }
      .place {
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--sb-text-secondary);
      }
      .side > .pill {
        grid-area: 2 / 2;
        justify-self: start;
        margin: 0 0 var(--sb-space-1);
      }
      :host([large]) .lines {
        grid-area: 3 / 2;
      }
      :host([large]) .side > .buttons {
        grid-area: 4 / 2;
        justify-content: flex-start;
        margin: var(--sb-space-2) 0 0;
      }
      /* Previous and next at the sides of play or pause, which stands out. */
      :host([large]) .buttons-compact > .btn {
        flex: none;
      }
      :host([large]) .buttons-compact > [aria-disabled="false"]:not(:first-child):not(:last-child) {
        flex: 0 1 calc(var(--sb-height-row-large) * 1.5);
        background: var(--sb-accent);
        color: var(--sb-on-accent);
      }
      :host([large]) .meta > * {
        display: inline-block;
        margin-bottom: var(--sb-space-2);
      }
      :host(:not([large])) .more {
        margin: 0;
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
      .who {
        /* Large text takes the whole line, and is not broken inside a word. */
        flex: 1 1 calc(var(--sb-font-size-row-title) * 8);
        min-width: 0;
        padding-right: var(--sb-space-2);
      }
      .who > .soft {
        margin: 0;
      }
      .right > .btn {
        flex: none;
        margin-left: var(--sb-space-2);
      }
      .right {
        display: flex;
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

  protected override renderTitle(item: Item): TemplateResult {
    const title = super.renderTitle(item);
    return this.large || this.isSilent(item)
      ? title
      : html`<div class="who">${title}<div class="soft">${this.face(item).word} \u00b7 ${this.loudness(item)}</div></div>`;
  }

  protected override renderValue(item: Item, face: Face): TemplateResult {
    if (this.isSilent(item)) return super.renderValue(item, face);
    // It stands beside the song.
    if (this.large) return html``;
    return html`<span class="right">${
      this.group !== undefined && this.rows(this.group).length > 1
        ? html`<button
            type="button"
            class="btn unfold"
            aria-expanded=${this.open ? "true" : "false"}
            aria-label=${`${this.words.speakers}: ${item.name}`}
            @click=${() => {
              this.open = !this.open;
            }}
          ><span class="label">${this.words.speakers}</span>${icon("forward")}</button>`
        : nothing
    }${super.keys(item, this.canAct()).map((spec) => renderButton({ ...spec, iconOnly: true }))}</span>`;
  }

  protected override renderNow(item: Item): TemplateResult | typeof nothing {
    const song = PLAYS.includes(meaning(item)) ? super.renderNow(item) : nothing;
    if (!this.large) return song;
    const face = this.face(item);
    return html`<div class="cover place">${icon("music")}</div>
      <span class="pill">${icon(face.icon)}${face.word}</span>${song}`;
  }

  protected override volume(item: Item, usable: boolean): TemplateResult | typeof nothing {
    // The list beside a large card has the slider of each speaker, and its sound.
    if (this.whole) return super.volume(item, usable);
    return this.large ? nothing : this.own(item, usable);
  }

  /** A small card has them in its head. */
  protected override keys(item: Item, usable: boolean): ButtonSpec[] {
    return this.large ? super.keys(item, usable) : [];
  }

  private get words(): MediaWords {
    return MEDIA_WORDS[languageOf(this.language)];
  }

  protected override willUpdate(changed: PropertyValues): void {
    const before = this.group;
    super.willUpdate(changed);
    // Nothing goes away under a hand: a group that ends here stays unfolded.
    if (changed.get("large") === true && (this.used || this.shadowRoot?.activeElement != null))
      this.open = true;
    this.used = false;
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

  /** The page asks before it is drawn again: the speaker with the focus, and whether that is on its switch. */
  holds(): Held | null {
    const active = this.shadowRoot?.activeElement ?? null;
    this.used = active !== null;
    return active && { id: this.speakerAt(active), turns: active.matches(".speaker .switch") };
  }

  /**
   * Takes the focus when the card that had it is gone: on the same switch, and else on what stands for the
   * speaker. Never on a control of another one. False: this speaker is not in this group.
   */
  focusOn({ id, turns }: Held): boolean {
    if (!this.group?.members.some((one) => one.id === id)) return false;
    const place = this.placeOf(id);
    const same = turns ? place?.querySelector<HTMLElement>(".switch") : null;
    if (same) same.focus({ preventScroll: true });
    else restOn(place);
    return true;
  }

  protected override speakerAt(control: Element): string {
    return control.closest<HTMLElement>(".speaker")?.dataset.id ?? super.speakerAt(control);
  }

  protected override placeOf(id: string): HTMLElement | null {
    const rows = Array.from(this.renderRoot.querySelectorAll<HTMLElement>(".speaker"));
    return rows.find((one) => one.dataset.id === id) ?? super.placeOf(id);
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
      if (stop()) this.wrong(item.name, this.words.noChange);
    }, CHANGE_MS);
    this.waits.add(timer);
  }

  private speaker(item: Item, group: Group): TemplateResult {
    const { words: t } = this;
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
    const mine = live && member && this.large;
    return html`<div class="speaker" role="listitem" data-id=${item.id}>
      <div class="line"><div class="who">${renderName(item.name, "", "name")}${
        mine ? html`<div class="soft">${this.loudness(item)}</div>` : nothing
      }</div><span class="right"><span class="soft">${says}</span>${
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
      ${mine ? this.own(item, usable) : nothing}
    </div>`;
  }

  private sets(item: Item): boolean {
    return volumeOf(item) !== null && hasFeature(item, MEDIA_FEATURES.volumeSet);
  }

  /** "Volume 34%", or what it will be. The slider tells it to a screen reader. */
  private loudness(item: Item): TemplateResult {
    const { words: t } = this;
    if (!this.sets(item)) return html`${t.noVolume}`;
    const to = this.draft?.get(item.id);
    return html`<span aria-hidden="true">${t.volume} ${
      to === undefined ? this.percent(volumeOf(item) ?? 0) : t.willBe(this.percent(to))
    }</span>`;
  }

  /** The slider of one speaker, and that it is muted. */
  private own(item: Item, usable: boolean): TemplateResult {
    return html`${
      this.sets(item)
        ? html`<snugboard-slider
            plain
            label=${this.words.volumeOf(item.name)}
            .min=${0}
            .max=${100}
            .step=${1}
            .value=${volumeOf(item)}
            .format=${(value: number) => this.percent(value)}
            language=${this.language}
            ?disabled=${!usable}
            @slider-draft=${({ detail }: CustomEvent<number | null>) => {
              this.draft = detail === null ? null : new Map([[item.id, detail]]);
            }}
            @slider-commit=${(event: CustomEvent<{ value: number }>) =>
              void this.one(item, "volume_set", { volume_level: event.detail.value / 100 }, event)}
          ></snugboard-slider>`
        : nothing
    }${this.sound(item, usable)}`;
  }

  /** The speakers of the page that can play along with this one, and those that do. */
  private rows({ leader, members }: Group): Item[] {
    return [
      leader,
      ...this.speakers.filter(
        (item) =>
          item !== leader && (members.includes(item) || belongTogether(leader.entity, item.entity)),
      ),
    ];
  }

  private speakersList(group: Group): TemplateResult | typeof nothing {
    const { words: t, speakers } = this;
    const rows = this.rows(group);
    const outside =
      group.others > 0 ? html`<p class="soft">${t.outside(group.others)}</p>` : nothing;
    if (rows.length < 2) {
      const pairs = speakers.some((one) => speakers.some((other) => canJoin(one, other)));
      return html`${outside}${pairs && group.others === 0 ? html`<p class="soft">${t.alone}</p>` : nothing}`;
    }
    // One template for both sizes, so that a card that grows under a hand keeps the switch and its focus.
    return html`${this.large ? html`<h2 class="heading">${t.speakers}</h2>` : nothing}${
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
