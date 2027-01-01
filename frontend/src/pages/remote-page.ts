// <snugboard-remote-page>: the remote of a TV that somebody chose (contract 3.3b). The keys come from the fixed
// lists of home/remote-data.ts. The arrows and the volume repeat while they are held, and stop at the release and
// at everything that can go wrong (cards/base/hold.ts). Nothing here says that the TV did something: it shows
// what the TV reports. Names, sources and apps are hostile input.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import "../cards/base/choice.ts";
import type { Address } from "../app/address.ts";
import { cardStyles } from "../cards/base/card-styles.ts";
import { Hold } from "../cards/base/hold.ts";
import { noticeStyles, renderNotice } from "../cards/base/notice.ts";
import { startAction } from "../cards/base/start-action.ts";
import { modelOf } from "../data/cache.ts";
import { flagAttr, hasFeature, numberAttr, textAttr } from "../data/features.ts";
import type { Item } from "../data/types.ts";
import "../home/remote-check.ts";
import { listedIn, requiresDeliberateAction } from "../home/deliberate.ts";
import { commandsOf, KEYS, listedBy, type RemoteKey, receiverOf } from "../home/remote-data.ts";
import { cleanName } from "../home/text.ts";
import type { ActionData, Entity, HomeSnapshot, HomeSource } from "../home/types.ts";
import { languageOf } from "../i18n/first.ts";
import { formatNumber } from "../i18n/format.ts";
import { messagesFor } from "../i18n/index.ts";
import { firstIcon } from "../icons/first.ts";
import { icon } from "../icons/icons.ts";
import { REMOTE_WORDS, type RemoteWords } from "./remote-words.ts";

const ENDS = ["pointerup", "pointercancel", "blur", "pagehide"] as const;
/**
 * What a TV can (MediaPlayerEntityFeature). Not from data/media.ts: shared by two parts that would be a file
 * of its own, one more for every room with a media player.
 */
const CAN = { mute: 8, turnOn: 128, turnOff: 256, volumeStep: 1024, sources: 2048 } as const;
/** A keyboard repeats a held key by itself, but not faster than this. */
const KEYBOARD_GAP_MS = 250;
/** The click after a touch comes within this. */
const CLICK_MS = 400;
/** What a press said goes away after this. */
const MESSAGE_MS = 8000;

interface Key {
  readonly name: string;
  readonly label: string;
  readonly face: unknown;
  readonly entity: Entity;
  readonly service: string;
  readonly data?: ActionData;
  readonly repeats?: boolean;
  /** What it does is done already: the sound is off. */
  readonly on?: boolean;
}

const idOf = (input: RemoteInput | undefined): string =>
  input !== undefined && "id" in input.address ? input.address.id : "";

export interface RemoteInput {
  readonly address: Address;
  readonly home: HomeSnapshot | undefined;
  readonly source: HomeSource | undefined;
  readonly language: string;
}

export class RemotePage extends LitElement {
  static override properties = {
    input: { attribute: false },
    message: { state: true },
  };

  /** What the shell gives to a page, in one: this page is for few homes, and rest.ts is for all. */
  declare input: RemoteInput | undefined;
  declare private message: string;
  private readonly hold = new Hold();
  private messageTimer: ReturnType<typeof setTimeout> | undefined;
  /** When a finger or a mouse let go: the click that follows at once was done already. */
  private releasedAt = Number.NEGATIVE_INFINITY;
  private keyboardAt = Number.NEGATIVE_INFINITY;

  constructor() {
    super();
    this.message = "";
  }

  static override styles = [
    ...cardStyles,
    noticeStyles,
    css`
      :host {
        display: block;
        max-width: calc(var(--sb-height-row-large) * 8);
        margin: 0 auto;
      }
      .status {
        margin: 0 0 var(--sb-space-4);
        color: var(--sb-text-secondary);
        text-align: center;
      }
      .status strong {
        color: var(--sb-text-primary);
      }
      .keys {
        display: flex;
        justify-content: space-between;
      }
      .keys > div {
        display: flex;
        flex: 1 1 0;
        flex-direction: column;
        justify-content: space-between;
      }
      .keys > .pad {
        display: grid;
        flex: 3 1 0;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        margin: 0 var(--sb-space-4);
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .key {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        min-width: 0;
        height: calc(var(--sb-height-row-large) + var(--sb-space-5));
        margin: 0;
        padding: 0;
        background: var(--sb-surface-control);
        color: var(--sb-text-primary);
        border: var(--sb-line-hairline) solid transparent;
        border-radius: var(--sb-radius-card);
        font: inherit;
        font-weight: var(--sb-font-weight-strong);
        cursor: pointer;
        -webkit-user-select: none;
        /* floor-ok: the prefixed form on the line above covers the floor */
        user-select: none;
        touch-action: manipulation;
      }
      /* A finger that holds a key does not scroll the page. */
      .key[data-repeats] {
        touch-action: none;
      }
      .keys > div:not(.pad) > .key {
        height: calc(var(--sb-height-row-large) + var(--sb-space-3));
      }
      .keys .sb-icon {
        --sb-icon-size: var(--sb-icon-size-large);
      }
      .pad .key {
        background: none;
      }
      .pad .key[data-key="ok"] {
        background: var(--sb-surface-control);
      }
      /* The sound is off: the key stays pressed, as the button for it on the card does. */
      .key[data-on] {
        background: var(--sb-surface-selected);
        border: var(--sb-line-strong) solid var(--sb-text-primary);
      }
      .key:active {
        border-color: var(--sb-accent);
      }
      .key[aria-disabled="true"] {
        color: var(--sb-text-muted);
        border: var(--sb-line-hairline) dashed var(--sb-text-muted);
        background: none;
        cursor: default;
      }
      /* Five dashed shapes against each other are noise: there the card has the dashes. */
      .pad .key[aria-disabled="true"] {
        background: none;
        border-color: transparent;
      }
      .pad[data-off] {
        border: var(--sb-line-hairline) dashed var(--sb-text-muted);
      }
      /* Without a key for mute it only says what the two around it are. */
      .keys > div > .sb-icon {
        align-self: center;
        color: var(--sb-text-secondary);
      }
      .pad [data-key="up"] {
        grid-area: 1 / 2;
      }
      .pad [data-key="left"] {
        grid-area: 2 / 1;
      }
      .pad [data-key="ok"] {
        grid-area: 2 / 2;
      }
      .pad [data-key="right"] {
        grid-area: 2 / 3;
      }
      .pad [data-key="down"] {
        grid-area: 3 / 2;
      }
      /* An arrow: the corner of a square. */
      .arrow {
        width: var(--sb-space-4);
        height: var(--sb-space-4);
        border: solid currentColor;
        border-width: var(--sb-line-strong) 0 0 var(--sb-line-strong);
        transform: rotate(45deg);
      }
      [data-key="right"] .arrow {
        transform: rotate(135deg);
      }
      [data-key="down"] .arrow {
        transform: rotate(225deg);
      }
      [data-key="left"] .arrow {
        transform: rotate(-45deg);
      }
      .more {
        margin-top: var(--sb-space-5);
        padding: 0 var(--sb-space-4);
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
      }
      .more > .line {
        padding: var(--sb-space-2) 0;
      }
      .more:empty {
        display: none;
      }
      .more > * + * {
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
      .power {
        height: var(--sb-height-row-large);
        margin-top: var(--sb-space-5);
      }
      .power .sb-icon {
        margin-right: var(--sb-space-2);
      }
      .said {
        min-height: var(--sb-space-6);
        margin: var(--sb-space-3) 0 0;
        text-align: center;
      }
    `,
  ];

  private readonly stop = () => this.hold.stop();
  private readonly release = () => {
    this.releasedAt = performance.now();
    this.hold.stop();
  };
  private readonly stopHidden = () => {
    if (document.visibilityState !== "visible") this.hold.stop();
  };

  override connectedCallback(): void {
    super.connectedCallback();
    // On the window: the finger can be somewhere else by then, or the key can be gone.
    for (const name of ENDS)
      window.addEventListener(name, name.startsWith("pointer") ? this.release : this.stop);
    document.addEventListener("visibilitychange", this.stopHidden);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.hold.stop();
    clearTimeout(this.messageTimer);
    for (const name of ENDS)
      window.removeEventListener(name, name.startsWith("pointer") ? this.release : this.stop);
    document.removeEventListener("visibilitychange", this.stopHidden);
  }

  protected override willUpdate(changed: PropertyValues): void {
    const before = changed.get("input") as RemoteInput | undefined;
    const moved = before !== undefined && idOf(before) !== this.tv;
    if (moved) this.message = "";
    if (moved || !this.connected() || this.why() !== "") this.hold.stop();
  }

  private get home(): HomeSnapshot | undefined {
    return this.input?.home;
  }

  private get language(): string {
    return this.input?.language ?? "en";
  }

  /** From the address: only looked up. */
  private get tv(): string {
    return idOf(this.input);
  }

  private get words(): RemoteWords {
    return REMOTE_WORDS[languageOf(this.language)];
  }

  private item(): Item | undefined {
    return this.home === undefined ? undefined : modelOf(this.home).items.get(this.tv);
  }

  private receiver(): Entity | null {
    const { home } = this;
    return home === undefined ? null : receiverOf(home.entities.get(this.tv), home.entities);
  }

  private connected(): boolean {
    return this.home?.connection === "connected" && this.home.freshness === "live";
  }

  /** Why no key can do anything now. Empty: they work, or the page on top says that there is no connection. */
  private why(): string {
    const t = this.words;
    const item = this.item();
    const receiver = this.receiver();
    if (item === undefined || receiver === null) return t.noRemote;
    const { entities, settings } = this.home as HomeSnapshot;
    const lookup = (id: string) => entities.get(id);
    if (
      [item.entity, receiver].some((entity) =>
        requiresDeliberateAction(entity, lookup, listedIn(settings)),
      )
    )
      return t.asks;
    if (!this.connected()) return "";
    if (item.report !== "live" || receiver.state?.availability !== "available") return t.silent;
    return this.isOff(item) ? t.isOff : "";
  }

  private isOff(item: Item): boolean {
    return /^(off|standby)$/.test(item.entity.state?.value ?? "");
  }

  private say(text: string): void {
    clearTimeout(this.messageTimer);
    this.message = text;
    if (text !== "")
      this.messageTimer = setTimeout(() => {
        this.message = "";
      }, MESSAGE_MS);
  }

  private async send(entity: Entity, service: string, data?: ActionData): Promise<boolean> {
    const outcome = await startAction(
      // No dialog: what asks first has no remote, and the source refuses it as well.
      { source: this.input?.source, home: this.home, dialog: null },
      { entityId: entity.id, service, ...(data === undefined ? {} : { data }) },
      {},
    );
    if (!this.isConnected) return false;
    this.say(
      outcome === "done" ? "" : outcome === "unknown" ? this.words.unknown : this.words.failed,
    );
    return outcome === "done";
  }

  private renderKey(key: Key, usable: boolean): TemplateResult {
    const { name, label, face, entity, service, data, repeats = false, on = false } = key;
    const press = (held: boolean) => {
      // Asked again at every repeat: the connection can be gone by now.
      const go = async () =>
        this.connected() && this.why() === "" && (await this.send(entity, service, data));
      this.hold.press(go, held);
    };
    return html`<button
      type="button"
      class="key"
      data-key=${name}
      ?data-repeats=${repeats}
      ?data-on=${on}
      aria-label=${label}
      aria-disabled=${usable ? "false" : "true"}
      @pointerdown=${(event: PointerEvent) => {
        if (!usable || event.button !== 0 || !event.isPrimary) return;
        // A mouse that is let go outside the window is heard too.
        (event.currentTarget as Element).setPointerCapture(event.pointerId);
        press(repeats);
      }}
      @lostpointercapture=${this.release}
      @contextmenu=${(event: Event) => event.preventDefault()}
      @keydown=${(event: KeyboardEvent) => {
        if (event.repeat && !repeats) event.preventDefault();
      }}
      @click=${(event: MouseEvent) => {
        const now = performance.now();
        // A click of a keyboard or a screen reader has no finger before it.
        const done = event.detail > 0 && now - this.releasedAt < CLICK_MS;
        if (done || !usable || now - this.keyboardAt < (repeats ? KEYBOARD_GAP_MS : 0)) return;
        this.keyboardAt = now;
        press(false);
      }}
    >${face}</button>`;
  }

  /** A source or an app: exactly one of what the TV lists. */
  private renderChoice(
    label: string,
    entity: Entity,
    options: readonly string[],
    now: string | null,
    service: string,
    key: "source" | "activity",
    usable: boolean,
  ): TemplateResult | typeof nothing {
    const t = this.words;
    return options.length === 0
      ? nothing
      : html`<div class="line"><span class="name">${label}</span><snugboard-choice
          label=${label}
          .options=${options.map((option) => cleanName(option, 255) ?? t.unnamed)}
          .place=${now === null ? -1 : options.indexOf(now)}
          ?usable=${usable}
          none=${t.noChoice}
          @choose=${({ detail }: CustomEvent<{ place: number }>) => {
            const option = options[detail.place];
            if (option !== undefined && option !== now)
              void this.send(entity, service, { [key]: option });
          }}
        ></snugboard-choice></div>`;
  }

  protected override render(): TemplateResult {
    const { home } = this;
    if (home === undefined || home.freshness === "loading")
      return html`<p>${renderNotice(home?.connection === "offline" ? "offline" : "loading", this.language)}</p>`;
    const t = this.words;
    const item = this.item();
    const receiver = this.receiver();
    const why = this.why();
    if (item === undefined || receiver === null || why === t.asks) return html`<p>${why}</p>`;
    const connected = this.connected();
    const usable = connected && why === "";
    const off = this.isOff(item);
    const live = connected && item.report === "live";
    const can = (feature: number) => hasFeature(item, feature);
    const commands = commandsOf(receiver) ?? [];
    const button = receiver.domain === "media_player";
    const command = (name: RemoteKey, face: unknown, repeats = false) => {
      const its = commands[KEYS.indexOf(name)] as string;
      return this.renderKey(
        {
          name,
          label: t.keys[name],
          face,
          entity: receiver,
          service: button ? "button" : "send_command",
          data: button ? { button: its } : { command: its },
          repeats,
        },
        usable,
      );
    };
    const arrow = (name: RemoteKey) => command(name, html`<span class="arrow"></span>`, true);
    const tv = item.entity;
    const volume = (name: "louder" | "softer", service: string, face: unknown) =>
      this.renderKey({ name, label: t[name], face, entity: tv, service, repeats: true }, usable);
    const muted = flagAttr(item, "is_volume_muted");
    const level = numberAttr(item, "volume_level", { min: 0, max: 1 });
    const percent = level === null ? null : Math.round(level * 100);
    const power = can(off ? CAN.turnOn : CAN.turnOff);
    const says = messagesFor(this.language).cards.common;
    return html`
      <p class="status">${
        live
          ? html`<strong>${off ? t.off : t.on}</strong>${
              off || percent === null
                ? nothing
                : html` · ${t.volumeIs(says.percent(formatNumber(this.language, percent)))}`
            }${!off && muted === true ? html` · ${t.muted}` : nothing}`
          : nothing
      }</p>
      <div class="keys">
        <div role="group" aria-label=${t.ways}>
          ${command("back", t.keys.back)}${command("home", firstIcon("home"))}
        </div>
        <div class="pad" ?data-off=${!usable} role="group" aria-label=${t.arrows}>
          ${arrow("up")}${arrow("left")}${command("ok", "OK")}${arrow("right")}${arrow("down")}
        </div>
        ${
          can(CAN.volumeStep)
            ? html`<div role="group" aria-label=${t.volume}>
                ${volume("louder", "volume_up", icon("add"))}
                ${
                  can(CAN.mute) && muted !== null
                    ? this.renderKey(
                        {
                          name: "mute",
                          label: `${t.mute}${muted ? `, ${t.muted}` : ""}`,
                          face: icon("volume-off"),
                          on: muted,
                          entity: tv,
                          service: "volume_mute",
                          data: { is_volume_muted: !muted },
                        },
                        usable,
                      )
                    : icon("volume")
                }
                ${volume("softer", "volume_down", icon("remove"))}
              </div>`
            : nothing
        }
      </div>
      <div class="more">${this.renderChoice(t.source, tv, can(CAN.sources) ? listedBy(tv, "source_list") : [], textAttr(item, "source"), "select_source", "source", usable)}${this.renderChoice(t.app, receiver, listedBy(receiver, "activity_list"), this.activity(receiver), "turn_on", "activity", usable)}</div>
      ${
        power
          ? html`<button
              type="button"
              class="key power"
              aria-disabled=${live ? "false" : "true"}
              @click=${() => {
                if (this.connected() && item.report === "live")
                  void this.send(tv, off ? "turn_on" : "turn_off");
              }}
            >${icon("power")}${off ? t.turnOn : t.turnOff}</button>`
          : nothing
      }
      <p class="said" role="status">${this.message || (connected ? why : "")}</p>
    `;
  }

  private activity(receiver: Entity): string | null {
    const now = receiver.state?.attributes.get("current_activity");
    return typeof now === "string" ? now : null;
  }
}

if (!customElements.get("snugboard-remote-page"))
  customElements.define("snugboard-remote-page", RemotePage);
