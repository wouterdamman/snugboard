// The last 24 hours (docs/contracts/3.3d-energy.md, section 3): which meters are asked, and what the lines are. Pure.
import type { EnergyPoint } from "../home/types.ts";
import { type EnergyPlan, flowOf, houseTerms, sumOf } from "./energy-plan.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export interface Spot {
  readonly at: number;
  /** In kW. Undefined: this home does not have it. Null: a gap. */
  readonly sun: number | null | undefined;
  readonly house: number | null | undefined;
}

export interface DayPlan {
  /** Averages of a power sensor, or the energy of each hour. */
  readonly power: boolean;
  readonly ids: readonly string[];
  readonly step: number;
}

const unique = (ids: readonly string[]) => Array.from(new Set(ids));

/** The line of the power when every part of it has a power sensor, and otherwise that of the meters. */
export function dayPlan(plan: EnergyPlan): DayPlan | null {
  const house = houseTerms(plan, "power");
  if (
    (house !== null || plan.solar !== null) &&
    (plan.solar === null || plan.solar.power.length > 0)
  )
    if (house !== null || houseTerms(plan, "energy") === null)
      return {
        power: true,
        step: 15 * MINUTE,
        ids: unique([
          ...(house ?? []).map(([id]) => id),
          ...(plan.solar?.power ?? []).map(([id]) => id),
          ...(plan.car === null || house === null ? [] : [plan.car]),
        ]),
      };
  const ids = unique([
    ...(houseTerms(plan, "energy") ?? []).map(([id]) => id),
    ...(plan.solar?.from ?? []),
  ]);
  return ids.length === 0 ? null : { power: false, step: HOUR, ids };
}

/** The start of the line: whole steps, so that it does not shift with every minute. */
export const startOf = (now: number, { step }: DayPlan) => Math.ceil((now - DAY) / step) * step;

export interface Day {
  readonly start: number;
  readonly step: number;
  readonly spots: readonly Spot[];
  /** The car could not be taken off. */
  readonly withCar: boolean;
}

export function dayOf(
  plan: EnergyPlan,
  day: DayPlan,
  rows: ReadonlyMap<string, readonly EnergyPoint[]>,
  now: number,
): Day {
  const { step } = day;
  const start = startOf(now, day);
  // By meter, the average of each step.
  const averages = new Map(
    day.ids.map((id) => {
      const sums = new Map<number, { total: number; count: number }>();
      for (const { at, value } of rows.get(id) ?? []) {
        const spot = Math.floor((at - start) / step);
        const sum = sums.get(spot) ?? { total: 0, count: 0 };
        sums.set(spot, { total: sum.total + value, count: sum.count + 1 });
      }
      return [id, sums] as const;
    }),
  );
  // Home Assistant keeps no history of it: then the house is with the car, and is called so.
  const silent = plan.car !== null && (!day.power || (averages.get(plan.car)?.size ?? 0) === 0);
  const seen = silent ? { ...plan, car: null } : plan;
  const energy = houseTerms(plan, "energy");
  const spots = Array.from({ length: Math.ceil((now - start) / step) }, (_, spot): Spot => {
    const read = (id: string) => {
      const sum = averages.get(id)?.get(spot);
      return sum === undefined ? null : sum.total / sum.count;
    };
    const at = start + spot * step;
    if (day.power) {
      const { sun, house } = flowOf(seen, read);
      return { at, sun, house };
    }
    const house = energy === null ? undefined : sumOf(energy, read);
    const from = plan.solar?.from ?? [];
    return {
      at,
      sun:
        from.length === 0
          ? undefined
          : sumOf(
              from.map((id) => [id, 1] as const),
              read,
            ),
      house: typeof house === "number" ? Math.max(0, house) : house,
    };
  });
  return { start, step, spots, withCar: silent && !(plan.carApart && plan.home !== null) };
}

/** The top of the axis: a round number that the line stays under, with a round half. */
export function topOf(spots: readonly Spot[]): number {
  const most = spots.reduce((top, { sun, house }) => Math.max(top, sun ?? 0, house ?? 0), 0.2);
  const ten = 10 ** Math.floor(Math.log10(most));
  return ten * ([1, 2, 4, 6, 8].find((times) => times * ten >= most) ?? 10);
}

/** The highest of a line and when, for who does not see it. */
export function highest(
  spots: readonly Spot[],
  line: "sun" | "house",
): { at: number; kw: number } | null {
  return spots.reduce<{ at: number; kw: number } | null>((top, spot) => {
    const kw = spot[line];
    return typeof kw === "number" && (top === null || kw > top.kw) ? { at: spot.at, kw } : top;
  }, null);
}
