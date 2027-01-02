// <snugboard-edit-energy>: the part Energy of the page Extras (docs/contracts/3.3d-energy.md, section 2). First what the
// energy settings of Home Assistant say, then what a person wants differently. A wrong sign says the opposite, so each
// meter says in words what Snugboard makes of it now. Names, units and ids are hostile input.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import "../app/shared.ts";
import { renderName } from "../cards/base/text.ts";
import { modelOf } from "../data/cache.ts";
import type { HomeModel, Item } from "../data/types.ts";
import { switchStyles } from "../design/row-styles.ts";
import { type EnergyPrefs, NO_PREFS } from "../home/energy-prefs.ts";
import { cleanName } from "../home/text.ts";
import type { HomeSnapshot, HomeSource } from "../home/types.ts";
import { firstMessagesFor, languageOf } from "../i18n/first.ts";
import type { ModulesWords } from "../i18n/modules.ts";
import {
  CHARGER,
  type ChargerKey,
  energyOptions,
  MAX_DEVICES,
  MAX_SENSORS,
  SIDES,
  type SideName,
} from "../modules/energy-options.ts";
import { AT_REST_KW, flowOf, isPower, kwOf, planOf, sumOf } from "../modules/energy-plan.ts";
import { powerIn } from "../modules/energy-text.ts";
import { choiceStyles } from "./choice-styles.ts";
import { ENERGY_EDIT_WORDS } from "./energy-words.ts";
import { foldStyles, renderFold } from "./fold.ts";
import "./pick-list.ts";
import { pickStyles, renderSwitch } from "./picks.ts";

const MOST: Readonly<Record<SideName, number>> = {
  grid: MAX_SENSORS,
  solar: 1,
  battery: MAX_SENSORS,
  home: 1,
};
/** What fits each part of a charger. */
const FITS: Readonly<Record<ChargerKey, (item: Item) => boolean>> = {
  charger_power: ({ entity }) => isPower(entity),
  charger_car: ({ entity }) => isPercent(entity.state?.attributes.get("unit_of_measurement")),
  charger_state: ({ entity }) =>
    /^(binary_sensor|sensor)$/.test(entity.domain) &&
    entity.state?.attributes.get("unit_of_measurement") === undefined,
  charger_mode: ({ entity }) => /^(input_)?select$/.test(entity.domain),
  charger_limit: ({ entity }) => /^(input_)?number$/.test(entity.domain),
};
const isPercent = (unit: unknown) => unit === "%";

export class EditEnergy extends LitElement {
  static override properties = {
    home: { attribute: false },
    source: { attribute: false },
    layers: { attribute: false },
    words: { attribute: false },
    store: { attribute: false },
    language: {},
    usable: { type: Boolean },
    open: { state: true },
    prefs: { state: true },
    failed: { state: true },
    said: { state: true },
  };

  declare home: HomeSnapshot | undefined;
  declare source: HomeSource | undefined;
  /** What each layer says under `modules`, the lowest first, with what was changed just now. */
  declare layers: readonly unknown[];
  declare words: ModulesWords;
  declare language: string;
  declare usable: boolean;
  /** Stores one option. Undefined takes it away. */
  declare store: (key: string, value: unknown) => void;
  declare private open: ReadonlySet<string>;
  declare private prefs: EnergyPrefs | null;
  declare private failed: boolean;
  declare private said: string;

  constructor() {
    super();
    this.layers = [];
    this.language = "en";
    this.usable = false;
    this.store = () => undefined;
    this.open = new Set();
    this.prefs = null;
    this.failed = false;
    this.said = "";
  }

  static override styles = [
    ...choiceStyles,
    switchStyles,
    pickStyles,
    foldStyles,
    css`
      :host {
        display: block;
      }
      p {
        margin: var(--sb-space-2) 0 var(--sb-space-3);
        overflow-wrap: anywhere;
      }
      h3 {
        margin: var(--sb-space-5) 0 var(--sb-space-2);
        font-size: var(--sb-font-size-body);
        font-weight: var(--sb-font-weight-strong);
      }
      .fold {
        background: var(--sb-surface-page);
      }
      .now {
        color: var(--sb-text-primary);
        font-weight: var(--sb-font-weight-strong);
      }
      .box {
        margin-bottom: var(--sb-space-3);
        padding: var(--sb-space-2) var(--sb-space-4);
        border: var(--sb-line-hairline) solid var(--sb-line);
        border-radius: var(--sb-radius-control);
      }
      button {
        cursor: pointer;
      }
      fieldset {
        margin: var(--sb-space-3) 0;
      }
    `,
  ];

  /** Not earlier: what the page gives is not here before the first draw when this file arrives after the page. */
  protected override firstUpdated(): void {
    void this.read();
  }

  private async read(): Promise<void> {
    try {
      this.prefs = (await (await this.source?.energy?.())?.settings()) ?? NO_PREFS;
    } catch {
      this.failed = true;
      this.prefs = NO_PREFS;
    }
  }

  private get t() {
    return ENERGY_EDIT_WORDS[languageOf(this.language)];
  }

  private nameOf(id: string): string {
    const home = this.home as HomeSnapshot;
    return modelOf(home).items.get(id)?.name ?? home.entities.get(id)?.name ?? cleanName(id) ?? "";
  }

  /** A list to choose from. Two of one meter stay in the order in which they were chosen. */
  private list(
    model: HomeModel,
    fits: (item: Item) => boolean,
    chosen: readonly string[],
    most: number,
    none: string,
    store: (next: readonly string[]) => void,
  ): TemplateResult {
    const { t, words } = this;
    const unnamed = firstMessagesFor(this.language).tile.unnamed;
    const items = Array.from(model.items.values()).filter(fits);
    const known = new Set(items.map(({ id }) => id));
    const things = [
      ...chosen
        .filter((id) => !known.has(id))
        .map((id) => ({
          id,
          name: this.nameOf(id),
          where: this.home?.entities.has(id) ? "" : t.gone,
        })),
      ...items.map(({ id, name, roomId }) => ({
        id,
        name,
        where: roomId === null ? t.noRoom : model.rooms.get(roomId)?.name || unnamed,
      })),
    ];
    if (things.length === 0) return html`<p>${none}</p>`;
    return html`<snugboard-pick-list
      .things=${things}
      .chosen=${chosen}
      ?usable=${this.usable}
      switches
      search=${words.search}
      unnamed=${unnamed}
      none=${words.nothingFound}
      .more=${words.more}
      @pick=${({ detail: { id, on } }: CustomEvent<{ id: string; on: boolean }>) => {
        this.said = "";
        if (!on) store(chosen.filter((other) => other !== id));
        // Where one fits, another one takes its place.
        else if (most === 1) store([id]);
        else if (chosen.length < most) store([...chosen, id]);
        else {
          this.said = t.full(most);
          this.requestUpdate();
        }
      }}
    ></snugboard-pick-list>`;
  }

  private fold(key: string, title: string, count: string, body: () => TemplateResult) {
    return renderFold({
      key,
      title,
      count,
      body,
      open: this.open,
      turn: (now) => {
        this.said = "";
        this.open = now;
      },
    });
  }

  protected override render(): TemplateResult | typeof nothing {
    const { home, t, prefs } = this;
    if (home === undefined || home.freshness === "loading") return nothing;
    if (prefs === null) return html`<p role="status">${t.reading}</p>`;
    const options = energyOptions(this.layers);
    const plan = planOf(prefs, options);
    const model = modelOf(home);
    const read = (id: string) => kwOf(home.entities.get(id));
    const flow = flowOf(plan, read);
    const power = (kw: number) => powerIn(this.language, kw);
    /** What the meter does now, as Snugboard understands it. */
    const sentence = (name: SideName): string => {
      const terms = plan[name]?.power ?? [];
      const kw = sumOf(terms, read);
      if (kw === null) return t.now.silent;
      if (name === "home") {
        const { house, car } = flow;
        if (typeof house !== "number") return t.now.silent;
        return typeof car === "number"
          ? t.now.houseApart(power(house), power(car))
          : t.now.house(power(house));
      }
      if (Math.abs(kw) < (name === "battery" ? AT_REST_KW : 0.0005)) return t.now.nothing;
      if (name === "solar") return t.now.sun(power(kw));
      if (name === "grid") return (kw > 0 ? t.now.fromGrid : t.now.toGrid)(power(kw));
      return (kw > 0 ? t.now.gives : t.now.charges)(power(kw));
    };
    const powers = (item: Item) => isPower(item.entity);
    const side = (name: SideName) => {
      const own = options.power[name];
      const meters = prefs[name];
      const { title, text } = t.parts[name];
      const has = (plan[name]?.power.length ?? 0) > 0;
      const whose = own.length > 0 ? t.chosen : meters.length > 0 ? t.ofHome : t.nothing;
      const turned = `${name}_turned`;
      const isTurned = name === "grid" || name === "battery" ? options.turned[name] : false;
      return this.fold(name, title, whose, () => {
        const names = own.length > 0 ? own : (plan[name]?.power ?? []).map(([id]) => id);
        return html`<p>${text}</p>
          ${
            has
              ? html`<div class="box"><p>${whose}: ${names.map((id, at) => html`${at === 0 ? "" : ", "}${renderName(this.nameOf(id), "")}`)}</p>
                <p class="now">${sentence(name)}</p>
                ${
                  name === "grid" || name === "battery"
                    ? html`<p>${t.turnNote}</p><div class="choices"><button
                        type="button"
                        class="turn"
                        aria-disabled=${this.usable ? nothing : "true"}
                        @click=${() => {
                          if (this.usable) this.store(turned, !isTurned || undefined);
                        }}
                      >${t.turn}</button></div>${isTurned ? html`<p>${t.turned}</p>` : nothing}`
                    : nothing
                }</div>`
              : meters.length > 0
                ? html`<p>${t.noPower}</p>`
                : nothing
          }
          ${
            name === "home" && has && plan.car !== null
              ? html`<fieldset ?disabled=${!this.usable}><div class="rows">${renderSwitch(
                  "car-apart",
                  t.carCounts,
                  t.carCountsNote,
                  !options.carApart,
                  (on) => this.store("car_apart", on ? undefined : true),
                )}</div></fieldset>`
              : nothing
          }
          ${this.list(model, powers, own, MOST[name], t.noSensors, (next) => this.store(name, next))}
          ${
            name === "battery" && plan.battery !== null
              ? html`<h3>${t.level}</h3>${this.list(
                  model,
                  FITS.charger_car,
                  options.level === null ? [] : [options.level],
                  1,
                  t.noThings,
                  (next) => this.store("battery_level", next[0]),
                )}`
              : nothing
          }`;
      });
    };
    const count = CHARGER.filter((key) => options.charger[key] !== null).length;
    return html`<p>${t.intro}</p>
      <div role="status">${this.failed ? html`<p>${t.failed}</p>` : nothing}${this.said === "" ? nothing : html`<p class="now">${this.said}</p>`}</div>
      ${SIDES.map(side)}
      ${this.fold(
        "charger",
        t.charger,
        count === 0 ? t.nothing : t.chosen,
        () =>
          html`<p>${t.chargerText}</p>${CHARGER.map((key) => {
            const id = options.charger[key];
            return html`<h3>${t.chargerParts[key]}</h3>
            ${
              key === "charger_power" && id !== null
                ? html`<p class="now">${typeof flow.car === "number" ? t.now.car(power(flow.car)) : t.now.silent}</p>`
                : nothing
            }
            ${this.list(model, FITS[key], id === null ? [] : [id], 1, t.noThings, (next) => this.store(key, next[0]))}`;
          })}`,
      )}
      ${this.fold(
        "devices",
        t.devices,
        options.devices !== null ? t.chosen : plan.devices.length > 0 ? t.ofHome : t.nothing,
        () =>
          html`<p>${t.devicesText}</p>${this.list(model, powers, options.devices ?? [], MAX_DEVICES, t.noSensors, (next) => this.store("devices", next))}`,
      )}`;
  }
}

if (!customElements.get("snugboard-edit-energy"))
  customElements.define("snugboard-edit-energy", EditEnergy);
