// <snugboard-energy-page>: what goes on with the power of the house (docs/contracts/3.3d-energy.md). Now comes from
// the states that are there already; today and the last 24 hours are asked every five minutes while the page is
// seen. What this home does not have is not there. Names, units and numbers are hostile input.
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from "lit";
import { cardStyles } from "../cards/base/card-styles.ts";
import { renderNotice } from "../cards/base/notice.ts";
import { stateText } from "../cards/base/state-text.ts";
import { renderName } from "../cards/base/text.ts";
import { tabletZone, zoneName } from "../cards/history/days.ts";
import { formatTime } from "../cards/history/format.ts";
import "../cards/items/mode-card.ts";
import type { SpeakerCard } from "../cards/items/speaker-card.ts";
import { modelOf } from "../data/cache.ts";
import { energyStyles } from "../design/energy-styles.ts";
import { type EnergyPrefs, NO_PREFS } from "../home/energy-prefs.ts";
import type { EnergyRoute, HomeSnapshot } from "../home/types.ts";
import { firstMessagesFor, languageOf } from "../i18n/first.ts";
import { formatNumber } from "../i18n/format.ts";
import { icon } from "../icons/icons.ts";
import "../modules/energy-chart.ts";
import type { EditView } from "../edit/editor.ts";
import { type Day, dayOf, dayPlan, startOf } from "../modules/energy-day.ts";
import { type EnergyOptions, energyOptions } from "../modules/energy-options.ts";
import {
  AT_REST_KW,
  type Battery,
  type EnergyPlan,
  type Flow,
  flowOf,
  fullAt,
  kwhOf,
  kwOf,
  percentOf,
  planOf,
  type Share,
  sharesOf,
  sumOf,
} from "../modules/energy-plan.ts";
import { powerIn, powerText } from "../modules/energy-text.ts";
import { ENERGY_WORDS, type EnergyWords } from "../modules/energy-words.ts";
import { sizeAll } from "../modules/size-all.ts";
import type { RemoteInput } from "./remote-page.ts";

const MINUTE = 60_000;
const EVERY = 5 * MINUTE;
/** So many devices, that use at least so much. */
const DEVICES = 6;
const DEVICE_KW = 0.005;

export interface EnergyInput extends RemoteInput {
  readonly dialog: SpeakerCard["dialog"];
  readonly edit: ((layer: "house", view: EditView) => void) | null;
}

interface Asked {
  readonly today: ReadonlyMap<string, number | null>;
  readonly day: Day | null;
  /** The time of Home Assistant at that moment. */
  readonly at: number;
  readonly key: string;
}

export class EnergyPage extends LitElement {
  static override properties = {
    input: { attribute: false },
    prefs: { state: true },
    failed: { state: true },
    asked: { state: true },
  };

  declare input: EnergyInput | undefined;
  /** Null: not read yet. */
  declare private prefs: EnergyPrefs | null;
  /** The settings of Home Assistant did not come. */
  declare private failed: boolean;
  declare private asked: Asked | null;
  private route: EnergyRoute | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  /** What is on its way, so that the same is not asked twice. */
  private asking: string | null = null;
  private tried = 0;
  /** The devices in the order in which they stand, and since when. */
  private order: { readonly ids: readonly string[]; readonly at: number } | null = null;
  private pointed = false;

  constructor() {
    super();
    this.prefs = null;
    this.failed = false;
    this.asked = null;
  }

  static override styles = [
    ...cardStyles,
    energyStyles,
    css`
      :host {
        display: block;
      }
      .page > * {
        box-sizing: border-box;
        min-width: 0;
        max-width: 100%;
        padding-right: var(--side);
      }
      h2 {
        margin: var(--sb-space-5) 0 var(--sb-space-2);
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-label);
        font-weight: var(--sb-font-weight-strong);
        letter-spacing: var(--sb-tracking-label);
        text-transform: uppercase;
      }
      /* Without devices the row to the periods has no heading that is seen. */
      .alone {
        margin-top: var(--sb-space-5);
      }
      .box {
        padding: var(--sb-space-3) var(--sb-space-4);
        background: var(--sb-surface-card);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-card);
        color: var(--sb-text-primary);
        font-size: var(--sb-font-size-body);
      }
      .soft,
      small {
        color: var(--sb-text-secondary);
      }
      p {
        margin: 0;
        overflow-wrap: anywhere;
      }
      .what {
        display: block;
        color: var(--sb-text-secondary);
      }
      .to {
        color: var(--sb-accent-text);
        font-weight: var(--sb-font-weight-strong);
      }
      .big,
      .middle {
        display: block;
        font-size: var(--big);
        font-weight: var(--sb-font-weight-light);
        letter-spacing: var(--sb-tracking-number);
        line-height: 1.15;
      }
      .middle {
        font-size: var(--sb-font-size-number-small);
      }
      .big.words {
        font-size: var(--sb-font-size-row-title);
        font-weight: var(--sb-font-weight-regular);
        letter-spacing: normal;
      }
      small {
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-regular);
        letter-spacing: normal;
      }
      .old {
        color: var(--sb-text-secondary);
      }
      .bar,
      .meter {
        display: flex;
        height: var(--bar);
        margin: var(--sb-space-3) 0 var(--sb-space-2);
        overflow: hidden;
        border-radius: var(--sb-radius-inner);
      }
      .meter {
        margin-bottom: 0;
        background: var(--sb-track);
      }
      .bar > i,
      .meter > i {
        display: block;
        box-sizing: border-box;
        /* To be seen with the colours of the system, where the ground is gone. */
        border: var(--sb-line-hairline) solid transparent;
      }
      .bar > i {
        flex: var(--size) 1 0;
      }
      .meter > i {
        width: calc(var(--size) * 1%);
      }
      .bar > i + i {
        margin-left: var(--sb-line-strong);
      }
      i[data-to] {
        background: var(--sb-text-secondary);
      }
      i[data-to="house"],
      .meter > i,
      i[data-line="sun"] {
        background: var(--sb-accent);
      }
      i[data-to="battery"] {
        opacity: 0.7;
      }
      i[data-to="grid"] {
        opacity: 0.4;
      }
      i[data-line="house"] {
        background: var(--sb-text-primary);
      }
      .key {
        display: flex;
        flex-wrap: wrap;
        margin: 0;
        padding: 0;
        list-style: none;
        color: var(--sb-text-secondary);
        font-size: var(--sb-font-size-meta);
      }
      .key > * {
        margin-right: var(--sb-space-4);
      }
      .key i {
        display: inline-block;
        margin-right: var(--sb-space-1);
      }
      .under {
        margin-top: var(--sb-space-2);
      }
      .two {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
      }
      .two > * + * {
        margin-left: var(--sb-space-3);
      }
      .two > .end {
        margin-left: auto;
        text-align: end;
      }
      .battery + .battery {
        margin-top: var(--sb-space-4);
        padding-top: var(--sb-space-3);
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
      strong {
        font-weight: var(--sb-font-weight-strong);
      }
      snugboard-mode-card {
        margin-top: var(--sb-space-2);
      }
      .rows {
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .rows > li,
      .rows > a {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: var(--sb-height-tap-min);
      }
      .list {
        padding-top: 0;
        padding-bottom: 0;
      }
      .rows > * + *,
      .rows + .rows {
        border-top: var(--sb-line-hairline) solid var(--sb-line);
      }
      .rows strong {
        margin-left: var(--sb-space-3);
        white-space: nowrap;
      }
      a {
        color: inherit;
        text-decoration: none;
        border-radius: var(--sb-radius-inner);
      }
      .btn {
        margin-top: var(--sb-space-3);
      }
    `,
  ];

  override connectedCallback(): void {
    super.connectedCallback();
    this.timer = setInterval(() => this.ask(true), EVERY);
    document.addEventListener("visibilitychange", this.seen);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.timer);
    document.removeEventListener("visibilitychange", this.seen);
  }

  private readonly seen = () => this.ask();

  private get t(): EnergyWords {
    return ENERGY_WORDS[languageOf(this.input?.language)];
  }

  private get language(): string {
    return languageOf(this.input?.language);
  }

  private options(): EnergyOptions {
    return energyOptions(this.input?.home?.settings?.energy ?? []);
  }

  private zone(): string | undefined {
    return zoneName(this.input?.home?.timeZone) ?? tabletZone();
  }

  private time(at: number): string {
    return formatTime(this.language, at, this.zone());
  }

  private live(): boolean {
    const home = this.input?.home;
    return home?.freshness === "live" && home.connection === "connected";
  }

  protected override updated(_changed: PropertyValues): void {
    sizeAll(this.renderRoot);
    this.ask();
  }

  /** Asks what is not here yet, or what is older than five minutes. Nobody looks or no connection: nothing. */
  private ask(again = false): void {
    const { source } = this.input ?? {};
    if (!this.isConnected || document.visibilityState === "hidden" || !this.live()) return;
    if (this.prefs === null) {
      // After it failed somebody has to press, or five minutes have to pass.
      if (this.asking !== null || (this.failed && !again)) return;
      this.asking = "settings";
      void Promise.resolve(source?.energy?.())
        .then((route) => {
          this.route = route ?? null;
          return route?.settings() ?? NO_PREFS;
        })
        .then(
          (prefs) => {
            // Before the next draw asks for the numbers.
            this.asking = null;
            this.prefs = prefs;
            this.failed = false;
          },
          () => {
            this.asking = null;
            this.failed = true;
          },
        );
      return;
    }
    const plan = planOf(this.prefs, this.options());
    const day = dayPlan(plan);
    const sides = this.totals(plan);
    const ids = Array.from(new Set([...sides.used, ...sides.back, ...sides.sun]));
    const key = [ids.join(), day?.power, day?.ids.join()].join("|");
    const now = source?.serverNow() ?? Date.now();
    const fresh = this.asked?.key === key && now - this.asked.at < EVERY - 1000;
    const { route } = this;
    // A question that failed is asked again after a minute, and not with every new state.
    if (
      route === null ||
      this.asking === key ||
      fresh ||
      (!again && Date.now() - this.tried < MINUTE && this.triedKey === key)
    )
      return;
    this.asking = key;
    this.triedKey = key;
    this.tried = Date.now();
    void Promise.all([
      route.today(ids),
      day === null ? new Map() : route.line(day.ids, startOf(now, day), now, day.power),
    ])
      .then(([today, rows]) => {
        if (this.asking !== key) return;
        this.asked = { today, day: day && dayOf(plan, day, rows, now), at: now, key };
      })
      // What was there stays, with its time.
      .catch(() => this.requestUpdate())
      .then(() => {
        if (this.asking === key) this.asking = null;
      });
  }
  private triedKey: string | null = null;

  /** The meters behind the numbers of today. */
  private totals({ grid, solar, home }: EnergyPlan) {
    const from = grid?.from ?? [];
    return {
      // Without a meter of the grid, what the house says that it used.
      used: from.length > 0 ? from : (home?.from ?? []),
      back: grid?.to ?? [],
      sun: solar?.from ?? [],
    };
  }

  private number(kw: number | null, size = "big"): TemplateResult {
    if (kw === null) return html`<span class="${size} words">${this.t.notKnown}</span>`;
    const [number, measure] = powerText(this.language, kw);
    return html`<span class="${size} ${this.live() ? "" : "old"}">${number} <small>${measure}</small></span>`;
  }

  private renderNow(flow: Flow, plan: EnergyPlan): TemplateResult | typeof nothing {
    const { t } = this;
    const { sun, grid, house } = flow;
    // With only a meter of the grid the house and the grid are one number.
    const only = [plan.solar, plan.battery, plan.home, plan.car].every((part) => part === null);
    // It gives back, so there is something that makes power: then that is what it says.
    const gives = only && house === null && typeof grid === "number";
    const parts: TemplateResult[] = [];
    const part = (word: string, kw: number | null, back = false) =>
      parts.push(
        html`<div><span class="what ${back ? "to" : ""}">${word}</span>${this.number(kw)}</div>`,
      );
    if (sun !== undefined) part(t.sun, sun);
    if (house !== undefined && !gives) part(t.house, house);
    if (grid !== undefined && (!only || gives)) {
      const back = grid !== null && grid < 0;
      part(back ? t.toGrid : t.fromGrid, grid === null ? null : Math.abs(grid), back);
    }
    if (parts.length === 0) return nothing;
    return html`<section>
      <h2>${t.now}</h2>
      <div class="box"><div class="three">${parts}</div>${this.renderShares(sharesOf(flow))}</div>
    </section>`;
  }

  private renderShares(shares: readonly Share[] | null): TemplateResult | typeof nothing {
    const { t, language } = this;
    if (shares === null || shares.length === 0) return nothing;
    return html`<div class="bar" aria-hidden="true">${shares.map(
      ({ goal, tenths }) => html`<i data-to=${goal} data-size=${tenths}></i>`,
    )}</div>
      <p class="sr-only" id="goes">${t.goes}:</p>
      <ul class="key" aria-labelledby="goes">${shares.map(
        ({ goal, tenths }) =>
          html`<li><i data-to=${goal}></i>${t.goal[goal]} ${formatNumber(language, tenths / 10, 1)}</li>`,
      )}<li aria-hidden="true">${t.goes}</li></ul>`;
  }

  /** The heading of what was asked, with until when it holds while there is no connection. */
  private heading(word: string, more = ""): TemplateResult {
    const old = this.asked !== null && !this.live();
    return html`<h2>${word}${more}${old ? html` · ${this.t.upTo(this.time(this.asked?.at ?? 0))}` : nothing}</h2>`;
  }

  private renderToday(plan: EnergyPlan): TemplateResult | typeof nothing {
    const { t, asked, language } = this;
    const { used, back, sun } = this.totals(plan);
    const sum = (ids: readonly string[]) =>
      asked === null
        ? undefined
        : sumOf(
            ids.map((id) => [id, 1] as const),
            (id) => asked.today.get(id) ?? null,
          );
    const only = back.length + sun.length === 0 || (plan.grid?.from.length ?? 0) === 0;
    const parts = [
      [only ? t.used : t.from, used],
      [t.back, back],
      [t.sun, sun],
    ] as const;
    const shown = parts.filter(([, ids]) => ids.length > 0);
    if (shown.length === 0) return nothing;
    return html`<section>
      ${this.heading(t.today)}
      <div class="three">${shown.map(([word, ids]) => {
        const kwh = sum(ids);
        return html`<div class="box"><span class="what">${word}</span>${
          kwh === undefined
            ? html`<span class="middle" aria-busy="true">…</span>`
            : kwh === null
              ? html`<span class="middle words">${t.notKnown}</span>`
              : html`<span class="middle ${this.live() ? "" : "old"}">${formatNumber(language, kwh, 1)} <small>kWh</small></span>`
        }</div>`;
      })}</div>
    </section>`;
  }

  private renderDay(plan: EnergyPlan): TemplateResult | typeof nothing {
    const { t, asked } = this;
    const want = dayPlan(plan);
    if (want === null) return nothing;
    const day = asked?.day ?? null;
    const has = (line: "sun" | "house") =>
      day?.spots.some((spot) => typeof spot[line] === "number");
    const some = has("sun") || has("house");
    return html`<section>
      ${this.heading(t.day, ` · kW${want.power ? "" : ` ${t.perHour}`}`)}
      <div class="box">${
        asked === null
          ? renderNotice("loading", this.language)
          : some
            ? html`<snugboard-energy-chart
                .day=${day}
                language=${this.language}
                .zone=${this.zone()}
              ></snugboard-energy-chart>`
            : html`<p class="soft">${t.noDay}</p>`
      }</div>
      ${
        some
          ? html`<p class="key under" aria-hidden="true">${
              has("sun") ? html`<span><i data-line="sun"></i>${t.sun}</span>` : nothing
            }${
              has("house")
                ? html`<span><i data-line=${has("sun") ? "house" : "sun"}></i>${day?.withCar ? t.houseWithCar : t.house}</span>`
                : nothing
            }</p>`
          : nothing
      }
    </section>`;
  }

  private renderBattery(
    home: HomeSnapshot,
    { name, power, level, capacity }: Battery,
    several: boolean,
  ): TemplateResult {
    const { t, language } = this;
    const kw = power.length === 0 ? undefined : sumOf(power, (id) => kwOf(home.entities.get(id)));
    const percent = level === null ? undefined : percentOf(home.entities.get(level));
    const full = this.live()
      ? fullAt(
          this.input?.source?.serverNow() ?? null,
          kw ?? null,
          percent ?? null,
          typeof capacity === "string" ? kwhOf(home.entities.get(capacity)) : capacity,
        )
      : null;
    const whose = name ?? (level === null ? null : (home.entities.get(level)?.name ?? null));
    const does =
      kw === undefined
        ? ""
        : kw === null
          ? t.notKnown
          : Math.abs(kw) < AT_REST_KW
            ? t.atRest
            : (kw < 0 ? t.charges : t.gives)(powerIn(language, kw));
    return html`<div class="battery">
      ${several && whose !== null ? html`<p>${renderName(whose, "")}</p>` : nothing}
      <div class="two">${
        percent === undefined
          ? nothing
          : percent === null
            ? html`<span class="big words">${t.notKnown}</span>`
            : html`<span class="big ${this.live() ? "" : "old"}"><span class="sr-only">${t.level}: </span>${formatNumber(language, percent)}<small>%</small></span>`
      }<div class="end"><p class=${kw && kw <= -AT_REST_KW ? "to" : ""}><strong>${does}</strong></p>${
        full === null ? nothing : html`<p class="soft">${t.full(this.time(full))}</p>`
      }</div></div>
      ${typeof percent === "number" ? html`<div class="meter" aria-hidden="true"><i data-size=${percent}></i></div>` : nothing}
    </div>`;
  }

  private renderCharger(
    home: HomeSnapshot,
    { charger }: EnergyOptions,
    flow: Flow,
  ): TemplateResult | typeof nothing {
    if (Object.values(charger).every((id) => id === null)) return nothing;
    const { t, language, input } = this;
    const model = modelOf(home);
    const { car } = flow;
    const state =
      charger.charger_state === null ? undefined : model.items.get(charger.charger_state);
    const says =
      state !== undefined
        ? state.report === "live"
          ? stateText(state, language)
          : t.notKnown
        : car === undefined || car === null
          ? t.notKnown
          : car >= AT_REST_KW
            ? t.charging
            : t.notCharging;
    const sun = (sharesOf(flow)?.find(({ goal }) => goal === "car")?.tenths ?? 0) / 10;
    const whence = !car || sun < 0.1 ? "" : sun >= car - 0.1 ? `, ${t.allSun}` : `, ${t.partSun}`;
    const percent =
      charger.charger_car === null ? undefined : percentOf(home.entities.get(charger.charger_car));
    const known = charger.charger_state !== null || charger.charger_power !== null;
    const operated = [charger.charger_mode, charger.charger_limit].filter(
      (id): id is string => id !== null && model.items.has(id),
    );
    return html`<section>
      <h2>${t.charger}</h2>
      <div class="box">
        <div class="two"><div>${known ? html`<p><strong dir="auto">${says}</strong></p>` : nothing}${
          car === undefined
            ? nothing
            : html`<p class="soft">${car === null ? t.notKnown : `${powerIn(language, car)}${whence}`}</p>`
        }</div>${
          percent === undefined
            ? nothing
            : html`<strong class="end"><span class="sr-only">${t.carLevel}: </span>${percent === null ? t.notKnown : `${formatNumber(language, percent)}%`}</strong>`
        }</div>
        ${operated.map(
          (id) => html`<snugboard-mode-card
            item-id=${id}
            form="row"
            .home=${home}
            .source=${input?.source}
            .dialog=${input?.dialog ?? null}
            language=${language}
          ></snugboard-mode-card>`,
        )}
      </div>
    </section>`;
  }

  /** The devices that use the most. They change places once a minute, and not while somebody is there. */
  private devicesNow(home: HomeSnapshot, plan: EnergyPlan) {
    const now = plan.devices
      .map((device) => ({ ...device, kw: kwOf(home.entities.get(device.rate)) }))
      .filter((device) => home.entities.has(device.rate));
    const busy = this.pointed || this.shadowRoot?.activeElement?.closest(".devices") != null;
    if (this.order === null || (!busy && Date.now() - this.order.at >= MINUTE)) {
      const most = now
        .filter(({ kw }) => kw !== null && kw >= DEVICE_KW)
        .sort((a, b) => (b.kw ?? 0) - (a.kw ?? 0))
        .slice(0, DEVICES);
      const ids = most.map(({ id }) => id);
      this.order = {
        ids: most
          .filter(({ within }) => within === null || !ids.includes(within))
          .map(({ id }) => id),
        at: Date.now(),
      };
    }
    return this.order.ids.reduce<typeof now>((all, id) => {
      const device = now.find((one) => one.id === id);
      return device === undefined ? all : [...all, device];
    }, []);
  }

  private renderDevices(home: HomeSnapshot, plan: EnergyPlan): TemplateResult {
    const { t, language } = this;
    const any = plan.devices.length > 0;
    const devices = any ? this.devicesNow(home, plan) : [];
    // The energy page of Home Assistant. Every user has it.
    const link = html`<div class="rows"><a @click=${this.leave} href="/energy"><span>${t.periods}</span>${icon("forward")}</a></div>`;
    return html`<section
      class="devices"
      @pointerenter=${() => {
        this.pointed = true;
      }}
      @pointerleave=${() => {
        this.pointed = false;
      }}
    >
      ${any ? html`<h2>${t.devices}</h2>` : html`<h2 class="sr-only">${t.periods}</h2>`}
      <div class="box list ${any ? "" : "alone"}">${
        !any
          ? nothing
          : html`<ul class="rows">${
              devices.length === 0
                ? html`<li class="soft">${t.noDevices}</li>`
                : devices.map(
                    ({ name, rate, kw }) =>
                      html`<li>${renderName(name ?? home.entities.get(rate)?.name, "")}<strong>${kw === null ? t.notKnown : powerIn(language, kw)}</strong></li>`,
                  )
            }</ul>`
      }${link}</div>
    </section>`;
  }

  /** As Home Assistant opens a page of its own. With a key held down the browser does what it always does. */
  private leave(event: MouseEvent): void {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    history.pushState(null, "", "/energy");
    // floor-ok: a plain event, as Home Assistant's own navigate sends it
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  protected override render(): TemplateResult {
    const { home, edit } = this.input ?? {};
    const { t, language, prefs } = this;
    if (home === undefined || home.freshness === "loading" || (prefs === null && !this.failed))
      return html`<p>${renderNotice("loading", language)}</p>`;
    const options = this.options();
    const plan = planOf(prefs ?? NO_PREFS, options);
    const flow = flowOf(plan, (id) => kwOf(home.entities.get(id)));
    const failed = this.failed
      ? html`<div role="status"><p class="soft">${t.failed}</p><button type="button" class="btn" @click=${() => this.ask(true)}>${firstMessagesFor(language).load.retry}</button></div>`
      : nothing;
    const charger = this.renderCharger(home, options, flow);
    const left = [this.renderNow(flow, plan), this.renderToday(plan)].filter(
      (part) => part !== nothing,
    );
    const day = this.renderDay(plan);
    const { batteries, devices } = plan;
    if (
      left.length === 0 &&
      day === nothing &&
      charger === nothing &&
      batteries.length + devices.length === 0
    )
      return html`${failed}${
        this.failed
          ? nothing
          : html`<p class="soft">${t.none}</p>${
              edit && home.settings?.admin
                ? html`<button type="button" class="btn" @click=${() => edit("house", "modules")}>${t.toExtras}</button>`
                : nothing
            }`
      }`;
    const more = batteries.length + devices.length > 0 || charger !== nothing;
    const battery =
      batteries.length === 0
        ? nothing
        : html`<section><h2>${t.battery}</h2><div class="box">${batteries.map((one) =>
            this.renderBattery(home, one, batteries.length > 1),
          )}</div></section>`;
    return more
      ? html`${failed}<div class="page"><div class="left">${left}${day}</div><div class="right">${battery}${charger}${this.renderDevices(home, plan)}</div></div>`
      : // Nothing at the right: what is now and today stand beside each other, and the day takes the whole width.
        html`${failed}<div class="page few">${left.map((part) => html`<div>${part}</div>`)}</div>${day}${this.renderDevices(home, plan)}`;
  }
}

if (!customElements.get("snugboard-energy-page"))
  customElements.define("snugboard-energy-page", EnergyPage);
