// The card of a speaker that can play along with others, on Home (docs/contracts/3.3c-media.md, section 4): the media
// card of that speaker, and while it plays with others one slider for the whole group. The Media page adds a list
// (speaker-card.ts); this is a file of its own, so that Home does not fetch that. Names are hostile input.
import { css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { modelOf } from "../../data/cache.ts";
import { flagAttr, hasFeature } from "../../data/features.ts";
import { MEDIA_FEATURES, volumeOf } from "../../data/media.ts";
import type { Item } from "../../data/types.ts";
import { listedIn, requiresDeliberateAction } from "../../home/deliberate.ts";
import type { ActionData } from "../../home/types.ts";
import { languageOf } from "../../i18n/first.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { averageOf, Movement, type Volumes } from "../../modules/group-volume.ts";
import { GROUP_WORDS, type GroupWords } from "../../modules/group-words.ts";
import { type Group, groupsOf, playersOf } from "../../modules/speakers.ts";
import { renderButton } from "../base/controls.ts";
import type { DeliberateOrigin, DeliberateResult } from "../base/deliberate-dialog.ts";
import { originOf } from "../base/item-card.ts";
import { startAction } from "../base/start-action.ts";
import { renderName } from "../base/text.ts";
import { MediaCard } from "./media-card.ts";

/** Between two rounds of the keyboard. The next one also waits for the answers to the one before. */
const ROUND_MS = 300;
/** What was said goes away after this. */
const SAID_MS = 20_000;

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** What had the focus went away: then the browser gives it to the page. */
export const focusFell = (): boolean => (document.activeElement ?? document.body) === document.body;

/** Gives the focus to a place that does nothing by itself: the next key must not change something else. */
export function restOn(place: HTMLElement | null): void {
  if (place === null) return;
  place.tabIndex = -1;
  place.focus({ preventScroll: true });
}

export class GroupCard extends MediaCard {
  static override properties = {
    ...MediaCard.properties,
    scope: { attribute: false },
    list: { type: Boolean, reflect: true },
    said: { state: true },
    draft: { state: true },
  };

  /** The players of the page. Null: all that are shown in a room. */
  declare scope: readonly string[] | null;
  /** With the list of the speakers: on the Media page. */
  declare list: boolean;
  declare protected said: TemplateResult | string;
  /** Where a person slides to: what each speaker will have. */
  declare protected draft: Volumes | null;
  protected speakers: readonly Item[] = [];
  protected group: Group | undefined;
  private movement: Movement | null = null;
  private keyboard = false;
  private wanted: number | null = null;
  private running = false;
  private saidTimer: ReturnType<typeof setTimeout> | undefined;
  /** The slider shows the whole group. Under a finger it never becomes the other one. */
  protected whole = false;
  private held = false;
  /** The last press was a key: then the own slider with the focus does not become the other one either. */
  private keyed = false;
  /** The speaker with the focus before the card was drawn again. */
  private focused: string | null = null;

  constructor() {
    super();
    this.scope = null;
    this.list = false;
    this.form = "brief";
    this.said = "";
    this.draft = null;
    this.addEventListener("pointerdown", () => {
      this.held = true;
      this.keyed = false;
    });
    this.addEventListener("keydown", () => {
      this.keyed = true;
    });
    this.addEventListener("focusin", () => {
      this.keyed = !this.held;
    });
    // The slider of the group may come now.
    this.addEventListener("focusout", () => this.requestUpdate());
  }

  static override styles = [
    ...MediaCard.styles,
    css`
      :host(:not([list])) .more {
        margin: 0;
      }
      .soft {
        margin: var(--sb-space-2) 0 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
        overflow-wrap: anywhere;
      }
      .soft:empty {
        margin: 0;
      }
      .level {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        margin-bottom: var(--sb-space-1);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
      }
      .sound {
        align-items: center;
        margin-top: var(--sb-space-2);
      }
    `,
  ];

  private get t(): GroupWords {
    return GROUP_WORDS[languageOf(this.language)];
  }

  override connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("pointerup", this.lifted);
    window.addEventListener("pointercancel", this.lifted);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    window.removeEventListener("pointerup", this.lifted);
    window.removeEventListener("pointercancel", this.lifted);
    clearTimeout(this.saidTimer);
    this.movement = null;
    this.draft = null;
    this.held = false;
  }

  private readonly lifted = (): void => {
    if (!this.held) return;
    // After the slider told where it was let go.
    setTimeout(() => {
      this.held = false;
      this.requestUpdate();
    });
  };

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    // What waits for an answer does not go out later, when the connection is back.
    if (this.wanted !== null && this.running && !this.canAct()) this.giveUp("refused");
    const { home, group: before } = this;
    const ready = home !== undefined && home.freshness !== "loading";
    this.speakers = ready ? playersOf(home, modelOf(home), this.scope).speakers : [];
    this.group = groupsOf(this.speakers).find(({ members }) =>
      members.some(({ id }) => id === this.itemId),
    );
    if (this.movement?.goesOn(this.volumes(), performance.now()) === false) {
      this.movement = null;
      this.draft = null;
    }
    const active = this.shadowRoot?.activeElement ?? null;
    this.focused = active && this.speakerAt(active);
    const own = this.keyed && !this.whole && active?.matches(".side > snugboard-slider");
    if (!this.held && !own) this.whole = this.volumes().size > 1;
    if (!changed.has("home") || before === undefined || this.group === undefined) return;
    const was = new Set(before.members.map(({ id }) => id));
    const now = new Set(this.group.members.map(({ id }) => id));
    const other = this.speakers.find(({ id }) => was.has(id) !== now.has(id));
    if (other !== undefined)
      this.tell(other.name, now.has(other.id) ? this.t.nowJoined : this.t.nowApart);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (this.focused === null || !focusFell()) return;
    restOn(this.placeOf(this.focused));
    this.requestUpdate();
  }

  /** The speaker that a control of this card is about. */
  protected speakerAt(_control: Element): string {
    return this.itemId;
  }

  /** What stands for a speaker in this card, and does nothing by itself. */
  protected placeOf(_id: string): HTMLElement | null {
    return this.renderRoot.querySelector<HTMLElement>(".card");
  }

  /** One call for one speaker of the list, and a sentence when it did not work. */
  protected async one(
    item: Item,
    service: string,
    data: ActionData | undefined,
    event: Event,
    to: Item = item,
  ): Promise<DeliberateResult> {
    const result = await this.send(to.id, service, data, originOf(event));
    const sentence = this.sentenceOf(result);
    if (sentence !== null) this.wrong(item.name, sentence);
    return result;
  }

  protected wrong(name: string, why: string | null): void {
    this.tell(name, `\u2013 ${why}`);
  }

  protected tell(name: string, what: string): void {
    clearTimeout(this.saidTimer);
    this.said = html`${renderName(name, "")} ${what}`;
    this.saidTimer = setTimeout(() => {
      this.said = "";
    }, SAID_MS);
  }

  private asksFirst(item: Item): boolean {
    const { home } = this;
    return (
      home === undefined ||
      requiresDeliberateAction(item.entity, (id) => home.entities.get(id), listedIn(home.settings))
    );
  }

  /** What the slider of the group moves: who reports a volume, can set it and does not ask first. */
  private volumes(): Volumes {
    const volumes = new Map<string, number>();
    for (const item of this.group?.members ?? []) {
      const volume = item.report === "live" ? volumeOf(item) : null;
      if (volume !== null && hasFeature(item, MEDIA_FEATURES.volumeSet) && !this.asksFirst(item))
        volumes.set(item.id, volume);
    }
    return volumes;
  }

  protected percent(value: number): string {
    return messagesFor(this.language).cards.common.percent(formatNumber(this.language, value));
  }

  private send(
    entityId: string,
    service: string,
    data: ActionData | undefined,
    origin: DeliberateOrigin,
  ): Promise<DeliberateResult> {
    return startAction(
      { source: this.source, home: this.home, dialog: this.dialog },
      { entityId, service, ...(data === undefined ? {} : { data }) },
      origin,
    );
  }

  // ---- The whole group ----

  private onDraft(target: number | null): void {
    if (target === null) {
      if (!this.running) this.draft = null;
      return;
    }
    this.movement ??= new Movement(this.volumes());
    this.draft = this.movement.volumesFor(target);
  }

  private async onCommit(event: CustomEvent<{ value: number }>): Promise<void> {
    // The group ended under the finger: this slider has nobody left to move.
    if (this.volumes().size < 2) return;
    this.wanted = event.detail.value;
    this.requestUpdate();
    if (this.running) return;
    this.running = true;
    const origin = originOf(event);
    // Who leaves the page right after a press did press: this goes on.
    while (this.wanted !== null) {
      const volumes = this.volumes();
      const usable = this.canAct();
      if (!usable || volumes.size < 2) {
        this.giveUp(usable ? "changed" : "refused");
        break;
      }
      // Somebody else changed a volume: what was not sent yet still counts, from what the speakers have now.
      this.movement ??= new Movement(volumes);
      const { movement } = this;
      const asked = Array.from(movement.ask(this.wanted, performance.now()));
      this.wanted = null;
      const results = await Promise.all([
        ...asked.map(([id, volume]) =>
          this.send(id, "volume_set", { volume_level: volume / 100 }, origin),
        ),
        pause(ROUND_MS),
      ]);
      const wrong = asked.findIndex((_, at) => results[at] !== "done");
      const item = this.speakers.find(({ id }) => id === asked[wrong]?.[0]);
      if (item !== undefined) {
        const silent = results[wrong] === "unknown";
        this.wrong(item.name, silent ? this.sentenceOf("unknown") : this.t.failed);
        // What is reported counts again, and not what was asked.
        this.movement = null;
      }
      // Without an answer what waits is old by now.
      if (this.wanted !== null && results.includes("unknown")) this.giveUp("unknown");
    }
    this.running = false;
    this.draft = null;
    if (!this.keyboard) this.movement = null;
    this.requestUpdate();
  }

  /** What waits is not sent, and the card says so: nobody may think that a press worked when it did not. */
  private giveUp(why: DeliberateResult): void {
    this.wanted = null;
    this.wrong(this.t.group, this.sentenceOf(why));
  }

  protected override volume(item: Item, usable: boolean): TemplateResult | typeof nothing {
    const { t, group } = this;
    const volumes = this.volumes();
    if (group === undefined || !this.whole)
      return html`${super.volume(item, usable)}${this.sound(item, usable)}`;
    const rest = group.members.filter(({ id }) => !volumes.has(id));
    const over = () => {
      this.keyboard = false;
      if (!this.running) this.movement = null;
    };
    return html`<snugboard-slider
        label=${t.group}
        .min=${0}
        .max=${100}
        .step=${1}
        .value=${this.wanted ?? (this.movement !== null && (this.running || this.keyboard) ? this.movement.target : averageOf(volumes))}
        .format=${(value: number) => this.percent(value)}
        language=${this.language}
        ?disabled=${!usable}
        @keydown=${() => {
          this.keyboard = true;
        }}
        @pointerdown=${over}
        @focusout=${over}
        @slider-draft=${(event: CustomEvent<number | null>) => this.onDraft(event.detail)}
        @slider-commit=${(event: CustomEvent<{ value: number }>) => void this.onCommit(event)}
      ></snugboard-slider>
      ${
        rest.length === 0
          ? nothing
          : html`<p class="soft">${t.without} ${rest.map(({ name }, at) => html`${at === 0 ? "" : ", "}${renderName(name, "")}`)}</p>`
      }`;
  }

  /** A speaker without sound says so, with the way out of it. The slider of the group never does that. */
  protected sound(item: Item, usable: boolean): TemplateResult | typeof nothing {
    if (flagAttr(item, "is_volume_muted") !== true) return nothing;
    return html`<div class="level sound"><span>${this.t.muted}</span>${
      hasFeature(item, MEDIA_FEATURES.volumeMute)
        ? renderButton({
            label: this.t.soundOn,
            name: this.t.soundOnOf(item.name),
            disabled: !usable,
            onPress: (event) =>
              void this.one(item, "volume_mute", { is_volume_muted: false }, event),
          })
        : nothing
    }</div>`;
  }

  protected override renderTitle(item: Item): TemplateResult {
    const members = this.group?.members ?? [];
    if (members.length < 2) return super.renderTitle(item);
    const rest = members.filter((one) => one !== item);
    // On Home there is one line for it: a screen reader still hears every name.
    if (!this.list)
      return html`<span class="name">${renderName(item.name, "")}<span aria-hidden="true"> + ${rest.length}</span><span class="sr-only">${rest.map(({ name }) => html` + ${renderName(name, "")}`)}</span></span>`;
    return html`<span class="name">${members.map(
      ({ name }, at) => html`${at === 0 ? "" : " + "}${renderName(name, "")}`,
    )}</span>`;
  }

  protected override controls(item: Item, usable: boolean): TemplateResult {
    return html`${super.controls(item, usable)}
      <div class="more">${this.below()}<p class="soft" role="status">${this.said}</p></div>`;
  }

  /** What stands under the controls: on the Media page the list. */
  protected below(): TemplateResult | typeof nothing {
    return nothing;
  }
}

if (!customElements.get("snugboard-group-card"))
  customElements.define("snugboard-group-card", GroupCard);
