// The questions about energy (docs/contracts/3.3d-energy.md, sections 1 and 5): what is sent to Home Assistant, and
// what is taken from its answer. Only reading. The demo answers the same questions with this code.
// So that the build keeps what this shares with the first load in one file.
import "../app/shared-first.ts";
import { type EnergyPrefs, idsOf, NO_PREFS, readPrefs } from "./energy-prefs.ts";
import { HomeSourceError } from "./errors.ts";
import type { EnergyPoint, EnergyRoute } from "./types.ts";

/** More meters than a page shows are not asked. */
export const MAX_ASKED = 24;
/** A day of five minutes, and some. */
const MAX_POINTS = 400;

type Message = { readonly type: string } & Readonly<Record<string, unknown>>;

const field = (from: unknown, key: string): unknown =>
  typeof from === "object" && from !== null && Object.prototype.hasOwnProperty.call(from, key)
    ? (from as Readonly<Record<string, unknown>>)[key]
    : undefined;
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** `send` is the gate of the source, `known` says whether an id is an entity of this home. */
export function energyRoute(
  send: (message: Message) => Promise<unknown>,
  known: (id: string) => boolean,
): EnergyRoute {
  let listed: ReadonlySet<string> = new Set();
  const allowed = (ids: readonly string[]): readonly string[] => {
    const all = Array.from(new Set(ids));
    if (all.length > MAX_ASKED || !all.every((id) => listed.has(id) || known(id)))
      throw new HomeSourceError("invalid", "not a meter of this home");
    return all;
  };
  return {
    async settings(): Promise<EnergyPrefs> {
      let answer: unknown;
      try {
        answer = await send({ type: "energy/get_prefs" });
      } catch (error) {
        // Nobody ever set up energy.
        if (field(error, "code") !== "not_found") throw error;
        return NO_PREFS;
      }
      const prefs = readPrefs(answer);
      listed = new Set(idsOf(prefs));
      return prefs;
    },

    async today(ids) {
      const answers = await Promise.all(
        allowed(ids).map(async (id) => {
          const answer = await send({
            type: "recorder/statistic_during_period",
            statistic_id: id,
            // Since midnight of Home Assistant, not of the tablet.
            calendar: { period: "day" },
            types: ["change"],
            units: { energy: "kWh" },
          });
          const change = field(answer, "change");
          return [id, finite(change) ? change : null] as const;
        }),
      );
      return new Map(answers);
    },

    async line(ids, start, end, power) {
      const asked = allowed(ids);
      const kind = power ? "mean" : "change";
      const answer =
        asked.length === 0
          ? {}
          : await send({
              type: "recorder/statistics_during_period",
              start_time: new Date(start).toISOString(),
              end_time: new Date(end).toISOString(),
              statistic_ids: asked,
              period: power ? "5minute" : "hour",
              types: [kind],
              units: { power: "kW", energy: "kWh" },
            });
      return new Map(
        asked.map((id): readonly [string, readonly EnergyPoint[]] => {
          const rows = field(answer, id);
          return [
            id,
            (Array.isArray(rows) ? rows : [])
              .slice(-MAX_POINTS)
              .reduce<EnergyPoint[]>((all, row) => {
                const at = field(row, "start");
                const value = field(row, kind);
                if (finite(at) && finite(value)) all.push({ at, value });
                return all;
              }, []),
          ];
        }),
      );
    },
  };
}
