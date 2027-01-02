// <snugboard-media-page>: the speakers and the TVs of the house (docs/contracts/3.3c-media.md). Speakers that play
// together are one card. Under the cards stand only the buttons that do something now. Names, sources and what a
// speaker says about its group are hostile input.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { cardStyles } from "../cards/base/card-styles.ts";
import { type ButtonSpec, renderButton } from "../cards/base/controls.ts";
import { originOf } from "../cards/base/item-card.ts";
import { renderNotice } from "../cards/base/notice.ts";
import { startAction } from "../cards/base/start-action.ts";
import { renderName } from "../cards/base/text.ts";
import { focusFell, restOn } from "../cards/items/group-card.ts";
import { type Held, isLarge, type SpeakerCard } from "../cards/items/speaker-card.ts";
import { sendNavigate } from "../cards/navigate.ts";
import { modelOf } from "../data/cache.ts";
import { hasFeature } from "../data/features.ts";
import { meaning } from "../data/meaning.ts";
import { MEDIA_FEATURES } from "../data/media.ts";
import type { Item } from "../data/types.ts";
import { wideCards } from "../design/media-styles.ts";
import { listedIn, requiresDeliberateAction } from "../home/deliberate.ts";
import { listedBy } from "../home/remote-data.ts";
import type { ActionData, HomeSnapshot, HomeSource } from "../home/types.ts";
import { languageOf } from "../i18n/first.ts";
import { icon } from "../icons/icons.ts";
import { GROUP_WORDS } from "../modules/group-words.ts";
import { type MediaOptions, mediaOptions } from "../modules/media-options.ts";
import { MEDIA_WORDS, type MediaWords } from "../modules/media-words.ts";
import { type Group, groupsOf, playersOf } from "../modules/speakers.ts";
import type { RemoteInput } from "./remote-page.ts";

/** What the row says goes away after this. */
const SAID_MS = 20_000;
/** Waves that go out. The music sign is that of the page itself. */
const RADIO_SIGN = "motion";
const SOUNDS: readonly string[] = ["playing", "buffering"];

interface MediaInput extends RemoteInput {
  readonly dialog: SpeakerCard["dialog"];
}

export class MediaPage extends LitElement {
  static override properties = {
    input: { attribute: false },
    said: { state: true },
    stations: { state: true },
    busy: { state: true },
  };

  declare input: MediaInput | undefined;
  declare private said: TemplateResult | string;
  /** The list of the stations is open. */
  declare private stations: boolean;
  declare private busy: boolean;
  private saidTimer: ReturnType<typeof setTimeout> | undefined;
  /** The control that had the focus, and the speaker in whose card it was. */
  private focused: { readonly at: HTMLElement; readonly on: Held | null } | null = null;

  constructor() {
    super();
    this.said = "";
    this.stations = false;
    this.busy = false;
  }

  static override styles = [
    ...cardStyles,
    css`
      :host {
        display: block;
      }
      .cards {
        display: flex;
        flex-wrap: wrap;
        margin: 0 calc(var(--sb-space-4) * -1) 0 0;
      }
      .cards > * {
        box-sizing: border-box;
        /* Half the width where two fit beside each other, and all of it where they do not. */
        flex: 0 1 calc((var(--sb-height-row-large) * 10 * var(--sb-scale, 1) - 100%) * 999);
        min-width: 50%;
        max-width: 100%;
        margin-bottom: var(--sb-space-4);
        padding-right: var(--sb-space-4);
      }
      .cards > [large] {
        flex-basis: 100%;
      }
      ${wideCards}
      .soft {
        margin: var(--sb-space-3) 0 0;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-body);
        overflow-wrap: anywhere;
      }
      .soft:empty {
        margin: 0;
      }
      .buttons > .btn {
        flex: 0 1 auto;
      }
      .list {
        margin-top: var(--sb-space-3);
      }
      .unfold > .label + .sb-icon {
        margin: 0 0 0 var(--sb-space-1);
        transform: rotate(90deg);
      }
      .unfold[aria-expanded="true"] > .label + .sb-icon {
        transform: rotate(-90deg);
      }
    `,
  ];

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearTimeout(this.saidTimer);
  }

  private get t(): MediaWords {
    return MEDIA_WORDS[languageOf(this.input?.language)];
  }

  protected override willUpdate(_changed: PropertyValues): void {
    const card = this.shadowRoot?.activeElement;
    let at = card;
    while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
    this.focused = at
      ? { at: at as HTMLElement, on: (card as Partial<SpeakerCard>).holds?.() ?? null }
      : null;
  }

  /**
   * A card that gets another place loses the focus, and so does one that goes. It comes back to the same control,
   * wherever that is now, and when that is gone to something that does nothing by itself.
   */
  protected override updated(): void {
    const { focused } = this;
    if (focused === null) return;
    const cards = Array.from(
      this.renderRoot.querySelectorAll<SpeakerCard>("snugboard-speaker-card"),
    );
    void Promise.all(cards.map((card) => card.updateComplete)).then(() => {
      if (!this.isConnected || !focusFell()) return;
      const { at, on } = focused;
      at.focus({ preventScroll: true });
      if (focusFell() && !(on !== null && cards.some((card) => card.focusOn(on))))
        restOn(this.renderRoot.querySelector<HTMLElement>(".foot, p"));
    });
  }

  private say(what: TemplateResult | string): void {
    clearTimeout(this.saidTimer);
    this.said = what;
    this.saidTimer = setTimeout(() => {
      this.said = "";
    }, SAID_MS);
  }

  /** One or more calls after one press, and the names of what did not change. */
  private async send(
    event: Event,
    calls: readonly { readonly item: Item; readonly service: string; readonly data?: ActionData }[],
    after: TemplateResult | string = "",
  ): Promise<void> {
    const { home, source, dialog } = this.input ?? {};
    if (this.busy) return;
    this.busy = true;
    this.say("");
    const origin = originOf(event);
    const results = await Promise.all(
      calls.map(({ item, service, data }) =>
        startAction(
          { source, home, dialog },
          { entityId: item.id, service, ...(data === undefined ? {} : { data }) },
          origin,
        ),
      ),
    );
    this.busy = false;
    const wrong = calls.filter((_, at) => !/^(done|cancelled)$/.test(results[at] as string));
    this.say(
      wrong.length === 0
        ? after
        : html`${GROUP_WORDS[languageOf(this.input?.language)].failed}: ${this.names(wrong.map(({ item }) => item))}`,
    );
  }

  private names(items: readonly Item[]): TemplateResult {
    return html`${items.map(({ name }, at) => html`${at === 0 ? "" : ", "}${renderName(name, "")}`)}`;
  }

  /** The buttons that do something now: the TVs first, the radio last but one. */
  private row(
    home: HomeSnapshot,
    options: MediaOptions,
    groups: readonly Group[],
    tvs: readonly Item[],
  ): TemplateResult | typeof nothing {
    const { t } = this;
    const usable = home.freshness === "live" && home.connection === "connected" && !this.busy;
    // By key: a button that goes must not turn into the next one under the focus.
    const buttons = new Map<string, TemplateResult>();
    const add = (spec: Omit<ButtonSpec, "disabled">) =>
      buttons.set(spec.icon ?? "", renderButton({ ...spec, disabled: !usable }));
    const several = tvs.length > 1;
    for (const tv of tvs) {
      if (tv.report !== "live") continue;
      const off = meaning(tv) === "off";
      if (hasFeature(tv, off ? MEDIA_FEATURES.turnOn : MEDIA_FEATURES.turnOff))
        buttons.set(
          tv.id,
          this.withName(
            tv,
            off ? t.turnOn : t.turnOff,
            "power",
            usable,
            (event) => void this.send(event, [{ item: tv, service: off ? "turn_on" : "turn_off" }]),
          ),
        );
    }
    for (const tv of tvs)
      if (home.settings?.remotes?.has(tv.id))
        buttons.set(
          `remote ${tv.id}`,
          this.withName(several ? tv : null, t.remote, "other", true, () =>
            sendNavigate(this, { page: "remote", id: tv.id }),
          ),
        );
    const model = modelOf(home);
    const stations = options.radio.reduce<{ item: Item; source: string }[]>((all, station) => {
      const item = model.items.get(station.entity);
      return item?.report === "live" &&
        groups.some(({ members }) => members.includes(item)) &&
        listedBy(item.entity, "source_list").includes(station.source)
        ? [...all, { item, source: station.source }]
        : all;
    }, []);
    const play = (event: Event, { item, source }: { item: Item; source: string }) =>
      void this.send(event, [{ item, service: "select_source", data: { source } }]);
    const [only] = stations;
    if (only !== undefined && stations.length === 1)
      add({ label: t.radio, icon: RADIO_SIGN, onPress: (event) => play(event, only) });
    else if (only !== undefined)
      buttons.set(
        RADIO_SIGN,
        html`<button
        type="button"
        class="btn unfold"
        aria-expanded=${this.stations ? "true" : "false"}
        @click=${() => {
          this.stations = !this.stations;
        }}
      >${icon(RADIO_SIGN)}<span class="label">${t.radio}</span>${icon("forward")}</button>`,
      );
    const sounds = [...groups.map(({ leader }) => leader), ...tvs].filter(
      (item) =>
        item.report === "live" &&
        SOUNDS.includes(meaning(item)) &&
        hasFeature(item, MEDIA_FEATURES.pause),
    );
    const asks = sounds.filter((item) =>
      requiresDeliberateAction(item.entity, (id) => home.entities.get(id), listedIn(home.settings)),
    );
    const calm = sounds.filter((item) => !asks.includes(item));
    if (calm.length > 0)
      add({
        label: t.pauseAll,
        icon: "pause",
        onPress: (event) =>
          void this.send(
            event,
            calm.map((item) => ({ item, service: "media_pause" })),
            html`${t.paused}: ${this.names(calm)}${asks.length === 0 ? "" : html`. ${t.asks}: ${this.names(asks)}`}`,
          ),
      });
    return html`<div class="foot">${
      buttons.size === 0
        ? nothing
        : html`<div class="buttons" role="group" aria-label=${t.tvs}>${repeat(
            Array.from(buttons),
            ([key]) => key,
            ([, button]) => button,
          )}</div>`
    }${
      this.stations && stations.length > 1
        ? html`<div class="buttons list" role="group" aria-label=${t.radio}>${repeat(
            stations,
            ({ item, source }) => `${item.id} ${source}`,
            (station) => html`<button
              type="button"
              class="btn"
              aria-disabled=${usable ? "false" : "true"}
              @click=${(event: Event) => {
                if (usable) play(event, station);
              }}
            >${renderName(station.source, "")}</button>`,
          )}</div>`
        : nothing
    }<p class="soft" role="status">${this.said}</p></div>`;
  }

  /** A button with the name of a thing of the house in it: that is text of the house, and isolated. */
  private withName(
    item: Item | null,
    label: string,
    sign: "power" | "other",
    usable: boolean,
    press: (event: Event) => void,
  ): TemplateResult {
    return html`<button
      type="button"
      class="btn"
      aria-disabled=${usable ? "false" : "true"}
      @click=${(event: Event) => {
        if (usable) press(event);
      }}
    >${icon(sign)}<span class="label">${label}${item === null ? nothing : html`: ${renderName(item.name, "")}`}</span></button>`;
  }

  protected override render(): TemplateResult {
    const { home, source, dialog = null, language = "en" } = this.input ?? {};
    if (home === undefined || home.freshness === "loading")
      return html`<p>${renderNotice("loading", language)}</p>`;
    const options = mediaOptions(home.settings?.media ?? []);
    const { speakers, tvs } = playersOf(home, modelOf(home), options.items);
    if (speakers.length + tvs.length === 0) return html`<p class="soft">${this.t.none}</p>`;
    const groups = groupsOf(speakers);
    return html`<div class="cards ${groups.filter((group) => isLarge(group, speakers)).length === 1 ? "one" : ""}">${repeat(
      groups,
      ({ leader }) => leader.id,
      (group) => html`<snugboard-speaker-card
        item-id=${group.leader.id}
        list
        ?large=${isLarge(group, speakers)}
        .scope=${options.items}
        .home=${home}
        .source=${source as HomeSource | undefined}
        .dialog=${dialog}
        language=${language}
      ></snugboard-speaker-card>`,
    )}</div>${this.row(home, options, groups, tvs)}`;
  }
}

if (!customElements.get("snugboard-media-page"))
  customElements.define("snugboard-media-page", MediaPage);
