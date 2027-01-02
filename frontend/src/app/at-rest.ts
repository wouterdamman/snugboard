// <snugboard-rest>: the tablet on the wall at rest (docs/contracts/3.3e-rest.md). It stands first in the page, over
// everything when it rests, and there is only one on a device where somebody turned it on. It operates nothing:
// a touch only takes it away. What an alarm is, is decided in data/security.ts.
//
// Floor: <dialog> and showModal() are Chrome 37 and Safari 15.4. Over the page in the top layer, so that nothing
// under it can be reached, also not what Home Assistant draws around this page.
import { html, LitElement, nothing, type TemplateResult } from "lit";
import "./shared.ts";
// The clock, the weather and Now of Home are in the same file as Home with modules.
import "../modules/arrange.ts";
import { stateText } from "../cards/base/state-text.ts";
import { renderName } from "../cards/base/text.ts";
import { modelOf } from "../data/cache.ts";
import { isLive, securitySummary } from "../data/security.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { PLACES, restStyles } from "../design/rest-styles.ts";
import { baseStyles } from "../design/styles.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { formatDateTime } from "../i18n/format-date.ts";
import { formatReported } from "../i18n/format-reported.ts";
import type { Language } from "../i18n/messages.ts";
import { securityLineWords } from "../i18n/security-line.ts";
import { loadWords } from "../i18n/words.ts";
import { firstIcon, iconStyles } from "../icons/first.ts";
import { homeIcon } from "../icons/home-paths.ts";
import { type Alarm, AlarmWatch } from "../modules/alarm-watch.ts";
import { momentOf, nowOf, weatherOf } from "../modules/facts.ts";
import { clockOf } from "../modules/greeting.ts";
import { isNight, type RestTimes, readRest } from "../modules/kept-rest.ts";
import { moduleOptions, own } from "../modules/options.ts";
import { REST_WORDS, type RestWords } from "../modules/rest-words.ts";
import { drawSign } from "../modules/signs.ts";
import { type Address, HOME } from "./address.ts";

/** What the page does for it. */
export interface RestPage extends HTMLElement {
  readonly home: HomeSnapshot | undefined;
  readonly address: Address;
  /** Somebody changes the dashboard, in the pencil or the gear menu. */
  readonly editor: unknown;
  /** What Lit asks at every change. Here it gets one of its own while this screen is there. */
  shouldUpdate?: () => boolean;
  sourceNow(): HomeSource | undefined;
  languageNow(): Language;
  go(to: Address): void;
  requestUpdate(): void;
}

const MINUTE = 60_000;
/** What needs attention: so many rows, and how many more there are. */
const LOOKS = 3;
/** So many rows of Now. */
const GOING = 2;
/** So long after the tap the page under it does not hear anything: a second tap of somebody in a hurry. */
const LEAVE_MS = 350;
/** A long press gives no click. */
const NO_CLICK_MS = 400;
/** What counts as a touch. What Home Assistant reports does not. */
const TOUCHES = ["pointerdown", "pointermove", "pointerup", "pointercancel", "wheel", "keydown"];

const minuteOf = (at: number, zone: unknown) => {
  const [hh = 0, mm = 0] = clockOf(at, zone).split(":").map(Number);
  return hh * 60 + mm;
};

export class RestScreen extends LitElement {
  static override properties = {
    rests: { state: true },
    leaves: { state: true },
    said: { state: true },
  };

  /** Set before it is in the page, and never again. */
  page!: RestPage;
  declare private rests: boolean;
  declare private leaves: boolean;
  /** What a screen reader hears at once. Filled after the screen is there, or it says nothing. */
  declare private said: string;
  private times: RestTimes = readRest();
  private readonly alarms = new AlarmWatch();
  /** The last touch, on a clock that only goes forward. Only in memory. */
  private last = 0;
  /** Nobody touched this page since it is here. */
  private untouched = true;
  /** The fingers that are down. */
  private readonly down = new Set<number>();
  private mouse = "";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lifted: ReturnType<typeof setTimeout> | undefined;
  /** The last moment that the data was of now, on the clock of Home Assistant. */
  private lastLive: number | null = null;
  /** Counts the minutes at rest, for the place on the screen. */
  private minutes = 0;
  private seen: unknown;

  constructor() {
    super();
    this.rests = false;
    this.leaves = false;
    this.said = "";
  }

  static override styles = [baseStyles, iconStyles, restStyles];

  override connectedCallback(): void {
    super.connectedCallback();
    this.last = performance.now();
    for (const type of TOUCHES)
      window.addEventListener(type, this.onTouch, { capture: true, passive: true });
    document.addEventListener("visibilitychange", this.tick);
    // Every change of the house and of the page comes by here. While the tablet rests nothing under it is drawn.
    this.page.shouldUpdate = () => {
      this.look();
      return !this.rests || this.leaves;
    };
    this.look();
    this.tick();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    for (const type of TOUCHES) window.removeEventListener(type, this.onTouch, { capture: true });
    document.removeEventListener("visibilitychange", this.tick);
    clearTimeout(this.timer);
    clearTimeout(this.lifted);
    // Then it is the one of Lit again.
    delete this.page.shouldUpdate;
    this.dialog?.close();
    this.rests = this.leaves = false;
    this.untouched = true;
    this.down.clear();
  }

  /** Another choice in the gear menu. */
  again(): void {
    this.times = readRest();
    this.tick();
  }

  private get dialog(): HTMLDialogElement | null {
    return this.renderRoot?.querySelector("dialog") ?? null;
  }

  /** The time of Home Assistant, or null while nobody knows it. */
  private now(): number | null {
    return this.page.sourceNow()?.serverNow() ?? null;
  }

  /** The data is of this moment. The source judges it again: a tablet that slept can have an old one. */
  private live(): boolean {
    const { home } = this.page;
    return (
      home !== undefined && isLive(modelOf(home)) && this.page.sourceNow()?.freshness() === "live"
    );
  }

  private night(): boolean {
    const now = this.now();
    return now !== null && isNight(minuteOf(now, this.page.home?.timeZone), this.times);
  }

  // ---- When ----

  private readonly onTouch = (event: Event): void => {
    const { type } = event;
    const { pointerId, pointerType, screenX, screenY } = event as PointerEvent;
    if (type === "pointerdown") this.down.add(pointerId);
    if (type === "pointerup" || type === "pointercancel") this.down.delete(pointerId);
    if (type === "pointermove" && pointerType === "mouse") {
      // A browser says that the mouse moved when only the page under it did.
      const place = `${screenX} ${screenY}`;
      if (place === this.mouse) return;
      this.mouse = place;
    }
    if (this.rests) return;
    this.last = performance.now();
    this.untouched = false;
    this.alarms.touch();
    if (this.timer === undefined) this.tick();
  };

  /** Something changed in the house or on the page. */
  private look(): void {
    const { home, editor } = this.page;
    if (home === undefined || home.freshness === "loading") return;
    if (this.live()) this.lastLive = this.now();
    if (this.seen !== home) {
      this.seen = home;
      this.alarms.see(modelOf(home), this.rests && !this.leaves);
      if (this.rests) this.requestUpdate();
    }
    if (editor === null && (this.timer === undefined || this.alarms.news)) this.tick();
  }

  /** Looks whether it is time, and when to look again. */
  private readonly tick = (): void => {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (document.visibilityState === "hidden") return;
    if (this.rests) {
      if (this.live()) this.lastLive = this.now();
      this.minutes += 1;
      this.requestUpdate();
      const now = this.now() ?? 0;
      this.timer = setTimeout(this.tick, MINUTE - (now % MINUTE) + 20);
      return;
    }
    const { home, editor } = this.page;
    // While somebody changes the dashboard nothing may be lost: the page calls again when that is over.
    if (home === undefined || home.freshness === "loading" || editor !== null) return;
    const { news, standing } = this.alarms;
    const left =
      this.last + (this.night() ? this.times.night : this.times.day) * MINUTE - performance.now();
    if (news && this.untouched) this.rest();
    else if (left > 0) this.timer = setTimeout(this.tick, left);
    // An alarm that somebody saw: the page stays. A finger that is down: the next touch calls again.
    else if (this.down.size === 0 && (news || standing.length === 0)) this.rest();
  };

  private rest(): void {
    const { page } = this;
    // An open question is answered with no.
    for (const element of Array.from(
      page.shadowRoot?.querySelectorAll("snugboard-deliberate-dialog, snugboard-history-dialog") ??
        [],
    ))
      element.shadowRoot?.querySelector<HTMLDialogElement>("dialog[open]")?.close();
    this.minutes = 0;
    this.leaves = false;
    this.said = "";
    this.rests = true;
    void this.updateComplete.then(() => {
      const { dialog } = this;
      if (!this.rests || dialog === null || dialog.open) return;
      dialog.showModal();
      this.tick();
      // Every tap ends on Home. It is drawn when somebody comes back.
      if (page.address.page !== "home") page.go(HOME);
    });
  }

  // ---- The first tap ----

  private readonly wake = (): void => {
    if (!this.rests || this.leaves) return;
    clearTimeout(this.lifted);
    const { page, alarms } = this;
    const to: Address = alarms.standing.length > 0 ? { page: "security" } : HOME;
    this.leaves = true;
    this.last = performance.now();
    this.untouched = false;
    alarms.touch();
    if (page.home !== undefined) alarms.see(modelOf(page.home), false);
    page.requestUpdate();
    page.go(to);
    setTimeout(() => {
      this.rests = false;
      this.dialog?.close();
      page.shadowRoot?.querySelector<HTMLElement>(".page-title")?.focus({ preventScroll: true });
      this.tick();
    }, LEAVE_MS);
  };

  /** The browser closed it, for example a second Escape. Not one of before, that says so late. */
  private readonly onClose = ({ target }: Event): void => {
    if (target === this.dialog && !this.dialog?.open) this.wake();
  };

  private readonly onUp = (): void => {
    clearTimeout(this.lifted);
    this.lifted = setTimeout(this.wake, NO_CLICK_MS);
  };

  /** A key counts when it is up again, so that one that is held does nothing on the page. */
  private readonly onKey = (event: KeyboardEvent): void => {
    event.preventDefault();
    if (event.type === "keyup") this.wake();
  };

  // ---- What it shows ----

  private clockAt(at: number): string {
    const { home } = this.page;
    const now = this.now();
    const zone = home?.timeZone;
    const language = this.page.languageNow();
    // As the large clock. Of another day it says which one.
    return now !== null && now - at > 20 * 60 * MINUTE
      ? formatDateTime(language, at, zone)
      : clockOf(at, zone);
  }

  /** "Smoke detector, Kitchen": the name that a person gave it, and its room when the name does not say it. */
  private whereOf(item: Item, model: HomeModel): string {
    const room = item.roomId === null ? undefined : model.rooms.get(item.roomId)?.name;
    return room === undefined || item.name.toLowerCase().includes(room.toLowerCase())
      ? item.name
      : `${item.name}, ${room}`;
  }

  private offline(t: RestWords): string {
    return this.lastLive === null ? t.offlineNow : t.offline(this.clockAt(this.lastLive));
  }

  private alarmFace(standing: readonly Alarm[], model: HomeModel, t: RestWords): TemplateResult {
    const language = this.page.languageNow();
    return html`${firstIcon("alarm")}${standing.map(
      ({ item, since, silent }) => html`<div class="alarm">
        <strong>${t.danger[item.kind] ?? t.alarm}</strong>
        ${renderName(this.whereOf(item, model), "")}${t.danger[item.kind] ? "" : `, ${stateText(item, language)}`}, ${t.began(this.clockAt(since))}
        ${silent ? html`<div>${t.silent}</div>` : nothing}
      </div>`,
    )}${this.live() ? nothing : html`<div class="old">${this.offline(t)}. ${t.old}</div>`}`;
  }

  /** What has to be read above everything else: alarms that ended, and that the data is old. */
  private notes(model: HomeModel, t: RestWords): readonly string[] {
    return [
      ...this.alarms.ended.map(({ item, since, until }) =>
        t.ended(
          `${t.danger[item.kind] ?? t.alarm}: ${this.whereOf(item, model)}`,
          this.clockAt(since),
          this.clockAt(until),
        ),
      ),
      ...(this.live() ? [] : [this.offline(t)]),
    ];
  }

  private rows(model: HomeModel, language: Language, t: RestWords): readonly TemplateResult[] {
    const { open, silent } = securitySummary(model);
    const quiet = silent.length;
    const looks = [
      ...open.map((item) => html`${renderName(item.name, "")} ${stateText(item, language)}`),
      // floor-ok: our own words, not a browser API
      ...(quiet > 0 ? [html`${securityLineWords(language).silent(quiet)}`] : []),
    ];
    const warn = (inside: unknown) =>
      html`<div class="row warns">${firstIcon("attention")}<span>${inside}</span></div>`;
    const options = moduleOptions(model.snapshot.settings?.layers ?? []).now;
    const named = new Set(open.map(({ id }) => id));
    const going =
      options === null
        ? []
        : nowOf(options, model, language).going.filter(
            ({ key }) => !named.has(options.rows.find((row) => row.key === key)?.entity ?? ""),
          );
    return [
      ...looks.slice(0, LOOKS).map(warn),
      ...(looks.length > LOOKS
        ? [html`<div class="row warns"><span>${t.more(looks.length - LOOKS)}</span></div>`]
        : []),
      ...going
        .slice(0, GOING)
        .map(
          ({ sign, name, text, warns }) =>
            html`<div class="row ${warns ? "warns" : ""}">${drawSign(sign)}<span>${renderName(name, "")} ${text}</span></div>`,
        ),
    ];
  }

  /** "20.8° inside", of the one sensor that somebody chose. */
  private inside(model: HomeModel, language: Language, t: RestWords): string {
    const layers = model.snapshot.settings?.layers ?? [];
    const id = layers.reduce<unknown>(
      (below, layer) => own(own(layer, "rest"), "inside") ?? below,
      undefined,
    );
    const item = typeof id === "string" ? model.items.get(id) : undefined;
    if (item?.report !== "live" || item.kind !== "temperature") return "";
    const degrees = formatReported(language, item.entity.state?.value ?? "");
    return degrees === null ? "" : t.inside(`${degrees}\u00b0`);
  }

  private face(model: HomeModel): { readonly name: string; readonly body: TemplateResult } {
    const language = this.page.languageNow();
    const t = REST_WORDS[language];
    const { standing } = this.alarms;
    if (standing.length > 0)
      return {
        name: "alarm",
        body: html`<span class="big">${this.alarmFace(standing, model, t)}</span>`,
      };
    const at = this.now();
    const live = this.live();
    const night = this.night();
    const moment = at === null ? null : momentOf(language, at, model.snapshot.timeZone);
    const notes = this.notes(model, t).map(
      (text) =>
        html`<div class="row warns">${night ? nothing : firstIcon("attention")}<span>${text}</span></div>`,
    );
    const clock = moment === null ? nothing : html`<div class="clock">${moment.clock}</div>`;
    if (night)
      return {
        name: "night",
        body: html`${clock}${notes.length > 0 ? html`<div class="rows">${notes}</div>` : nothing}`,
      };
    const layers = model.snapshot.settings?.layers ?? [];
    const ids = layers.reduce<readonly string[]>((below, layer) => {
      const its = own(own(layer, "greeting"), "weather");
      return Array.isArray(its) ? its.filter((id): id is string => typeof id === "string") : below;
    }, []);
    const weather = live ? weatherOf(model, ids, language) : null;
    const around = [weather?.text ?? "", live ? this.inside(model, language, t) : ""].filter(
      Boolean,
    );
    const rows = [...notes, ...(live ? this.rows(model, language, t) : [])];
    return {
      name: "day",
      body: html`${clock}
        ${moment === null ? nothing : html`<div class="date">${moment.date}</div>`}
        ${
          around.length === 0
            ? nothing
            : html`<div class="soft">${weather?.sky === undefined ? nothing : homeIcon(weather.sky)}${around.join(" \u00b7 ")}</div>`
        }
        ${rows.length === 0 ? nothing : html`<div class="rows">${rows}</div>`}`,
    };
  }

  protected override updated(): void {
    // The words that an alarm says, for who does not see the screen. Not before it is there.
    const { standing } = this.alarms;
    const { home } = this.page;
    if (!this.dialog?.open || home === undefined) return;
    const language = this.page.languageNow();
    const t = REST_WORDS[language];
    this.said = standing
      .map(
        ({ item, since }) =>
          `${t.alarm}: ${t.danger[item.kind] ?? stateText(item, language)}, ${this.whereOf(item, modelOf(home))}, ${t.began(this.clockAt(since))}.`,
      )
      .join(" ");
  }

  protected override render(): TemplateResult | typeof nothing {
    const { home } = this.page;
    if (!this.rests || home === undefined) return nothing;
    const language = this.page.languageNow();
    const t = REST_WORDS[language];
    const { name, body } = this.face(modelOf(home));
    return html`<dialog
      lang=${language}
      data-face=${name}
      ?data-leaves=${this.leaves}
      aria-label=${name === "alarm" ? t.alarm : t.home}
      @cancel=${(event: Event) => event.preventDefault()}
      @close=${this.onClose}
    >
      <div class="all"><div class="sr-only" role="alert">${this.said}</div><span class="block" id="face" data-place=${this.minutes % PLACES}>${body}</span><button
        type="button"
        aria-label=${name === "alarm" ? t.toSecurity : t.home}
        aria-describedby="face"
        @click=${this.wake}
        @pointerup=${this.onUp}
        @keydown=${this.onKey}
        @keyup=${this.onKey}
      ></button></div>
    </dialog>`;
  }
}

if (!customElements.get("snugboard-rest")) customElements.define("snugboard-rest", RestScreen);

/**
 * Once per page, and again after another choice. `of`: the page (Shell), which the first load knows and this file not:
 * it has everything of RestPage.
 */
export function restOn(of: HTMLElement): void {
  const page = of as RestPage;
  const root = page.shadowRoot;
  if (root === null) return;
  const here = root.querySelector<RestScreen>("snugboard-rest");
  if (here !== null) {
    here.again();
    return;
  }
  const element = new RestScreen();
  element.page = page;
  // An alarm has to have its words too.
  void loadWords("pages", page.languageNow()).then(() => element.requestUpdate());
  // First in the page: what Lit draws comes after it and never takes it away.
  root.insertBefore(element, root.firstChild);
}
