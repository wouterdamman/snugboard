// The media card (1.5). The state word is ours. Title, artist, app and the picture are hostile
// input: texts are cleaned and isolated, the picture goes through `localUrl` only, is decorative
// (empty alt) and, when it is refused or does not load, leaves a normal card. What is playing is
// shown only while the data is live, so an old title never looks current. Each control is there
// only when `supported_features` has it, and a state that is not reported draws no control.
import { css, html, nothing, type TemplateResult } from "lit";
import { flagAttr, hasFeature, textAttr } from "../../data/features.ts";
import { meaning } from "../../data/meaning.ts";
import { MEDIA_FEATURES, volumeOf } from "../../data/media.ts";
import type { Item } from "../../data/types.ts";
import type { ActionData } from "../../home/types.ts";
import { languageOf } from "../../i18n/first.ts";
import { formatNumber } from "../../i18n/format.ts";
import { messagesFor } from "../../i18n/index.ts";
import { cardStyles, wideStyles } from "../base/card-styles.ts";
import { type ButtonSpec, renderButtonRow } from "../base/controls.ts";
import { type Face, ItemCard } from "../base/item-card.ts";
import { renderName } from "../base/text.ts";
import { localUrl } from "../base/url.ts";
import { WideController } from "../base/wide.ts";
import { sendNavigate } from "../navigate.ts";
import "../base/slider.ts";

/** The picture address of the item, checked, or null. */
export function pictureOf(item: Item): string | null {
  return localUrl(item.entity.state?.attributes.get("entity_picture"));
}

/** The word of its one button that not every home has. */
const REMOTE = { en: "Remote", nl: "Afstandsbediening" } as const;

type Shown = Omit<ButtonSpec, "onPress" | "disabled">;

export class MediaCard extends ItemCard {
  static override properties = { ...ItemCard.properties, pictureFailed: { state: true } };
  declare pictureFailed: string;

  static override styles = [
    ...cardStyles,
    wideStyles,
    css`
      .side > * + * {
        margin-top: var(--sb-space-3);
      }
      .now {
        display: flex;
        align-items: flex-start;
      }
      .cover {
        flex: none;
        width: var(--sb-height-row-large);
        height: var(--sb-height-row-large);
        margin-right: var(--sb-space-3);
        border-radius: var(--sb-radius-inner);
        background: var(--sb-track);
        object-fit: cover;
      }
      /* The short form: what it does, and play or pause at the end of that line. */
      .brief {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
      }
      .brief > * + * {
        grid-column: 1 / -1;
      }
      .brief > .buttons-compact {
        grid-column: 2;
        margin: 0 0 0 var(--sb-space-3);
      }
      .lines {
        flex: auto;
        min-width: 0;
      }
      .title {
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-strong);
      }
      .sub {
        display: block;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
      }
    `,
  ];

  readonly wide = new WideController(this);

  constructor() {
    super();
    this.pictureFailed = "";
  }

  protected override face(item: Item): Face {
    const t = messagesFor(this.language).cards.media;
    const state = meaning(item) as keyof typeof t.states;
    const word = t.states[state];
    switch (state) {
      case "playing":
        return { icon: "play", word, tone: "active" };
      case "paused":
        return { icon: "pause", word, tone: "idle" };
      case "buffering":
        return { icon: "loading", word, tone: "active" };
      case "off":
        return { icon: "power", word, tone: "idle" };
      default:
        return { icon: "music", word, tone: "idle" };
    }
  }

  /** Title, artist and app, only for a state that plays, only with live data. */
  protected renderNow(item: Item): TemplateResult | typeof nothing {
    const t = messagesFor(this.language).cards.media;
    const state = meaning(item);
    if (this.currentNotice() !== null || state === "off") return nothing;
    if (state !== "playing" && state !== "paused" && state !== "buffering") {
      return html`<p class="sub">${t.nothingPlaying}</p>`;
    }
    const title = textAttr(item, "media_title");
    const artist = textAttr(item, "media_artist");
    const app = textAttr(item, "app_name");
    const picture = pictureOf(item);
    const shown = picture !== null && this.pictureFailed !== picture ? picture : null;
    if (title === null && artist === null && app === null && shown === null) return nothing;
    return html`<div class="now">
      ${
        shown === null
          ? nothing
          : html`<img class="cover" src=${localUrl(shown) ?? nothing} alt="" referrerpolicy="no-referrer" @error=${() => {
              this.pictureFailed = shown;
            }} />`
      }
      <div class="lines">
        ${title === null ? nothing : renderName(title, "", "title")}
        ${artist === null ? nothing : html`<span class="sub">${renderName(artist, "")}</span>`}
        ${app === null || this.form === "brief" ? nothing : html`<span class="sub">${renderName(app, "")}</span>`}
      </div>
    </div>`;
  }

  /** Only play or pause, and no other track. */
  protected get small(): boolean {
    return this.form === "brief";
  }

  /** The slider of its volume. */
  protected volume(item: Item, usable: boolean): TemplateResult | typeof nothing {
    const t = messagesFor(this.language).cards.media;
    const volume = volumeOf(item);
    return hasFeature(item, MEDIA_FEATURES.volumeSet) && volume !== null
      ? html`<snugboard-slider
          label=${this.form === "brief" ? `${t.volume}: ${item.name}` : t.volume}
          .min=${0}
          .max=${100}
          .step=${1}
          .value=${volume}
          .format=${(value: number) =>
            messagesFor(this.language).cards.common.percent(formatNumber(this.language, value))}
          language=${this.language}
          ?disabled=${!usable}
          ?busy=${this.busy}
          @slider-commit=${(event: CustomEvent<{ value: number }>) =>
            this.act(event, "volume_set", { volume_level: event.detail.value / 100 })}
        ></snugboard-slider>`
      : nothing;
  }

  private key(spec: Shown, usable: boolean, service: string, data?: ActionData): ButtonSpec {
    return { ...spec, disabled: !usable, onPress: (event) => this.act(event, service, data) };
  }

  /** The buttons for what plays, or the one that turns it on. */
  protected keys(item: Item, usable: boolean): ButtonSpec[] {
    const t = messagesFor(this.language).cards.media;
    const state = meaning(item);
    const playing = state === "playing" || state === "buffering";
    const specs: ButtonSpec[] = [];
    const add = (spec: Shown, service: string) => specs.push(this.key(spec, usable, service));
    if (state === "off") {
      if (hasFeature(item, MEDIA_FEATURES.turnOn))
        add({ label: t.turnOn, icon: "power" }, "turn_on");
      return specs;
    }
    if (!this.small && hasFeature(item, MEDIA_FEATURES.previousTrack)) {
      add({ label: t.previous, icon: "previous", iconOnly: true }, "media_previous_track");
    }
    if (playing && hasFeature(item, MEDIA_FEATURES.pause)) {
      add({ label: t.pause, icon: "pause", iconOnly: true }, "media_pause");
    } else if (!playing && hasFeature(item, MEDIA_FEATURES.play)) {
      add({ label: t.play, icon: "play", iconOnly: true }, "media_play");
    }
    if (!this.small && hasFeature(item, MEDIA_FEATURES.nextTrack)) {
      add({ label: t.next, icon: "next", iconOnly: true }, "media_next_track");
    }
    return specs;
  }

  protected override controls(item: Item, usable: boolean): TemplateResult {
    const t = messagesFor(this.language).cards.media;
    const brief = this.form === "brief";
    const off = meaning(item) === "off";
    const specs = this.keys(item, usable);
    // Somebody gave this TV a remote (contract 3.3b). Opening it does nothing in the home.
    const remote =
      !brief && this.home?.settings?.remotes?.has(item.id)
        ? renderButtonRow([
            {
              label: REMOTE[languageOf(this.language)],
              onPress: () => sendNavigate(this, { page: "remote", id: item.id }),
            },
          ])
        : nothing;
    const muted = flagAttr(item, "is_volume_muted");
    const extra: ButtonSpec[] = [];
    const more = (feature: number) => !brief && !off && hasFeature(item, feature);
    if (more(MEDIA_FEATURES.volumeMute) && muted !== null) {
      // One name for the button; `pressed` says that it is muted, and so does the icon.
      extra.push(
        this.key(
          { label: t.mute, icon: muted ? "volume-off" : "volume", pressed: muted },
          usable,
          "volume_mute",
          { is_volume_muted: !muted },
        ),
      );
    }
    if (more(MEDIA_FEATURES.turnOff))
      extra.push(this.key({ label: t.turnOff, icon: "power" }, usable, "turn_off"));
    return html`
      <div class="side ${this.small ? "brief" : ""}">
        ${this.renderNow(item)}
        ${specs.length === 0 ? nothing : renderButtonRow(specs, off ? undefined : "icons")}
      ${off ? nothing : this.volume(item, usable)}
      ${extra.length === 0 ? nothing : renderButtonRow(extra, "apart")}
      ${remote}
      </div>
    `;
  }
}

if (!customElements.get("snugboard-media-card")) {
  customElements.define("snugboard-media-card", MediaCard);
}
