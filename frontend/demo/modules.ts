// The settings of the demo with every module of Home. Fetched only when the address asks for it.
import { FAMILY_MODULES } from "./houses/family.ts";
import type { DemoHouse } from "./types.ts";

type Layer = Record<string, unknown>;

/**
 * "modules": every module of Home, with rows of every form. Found by what things are, so every house
 * has its own: what cleans and plays, a select with a state that counts, a number, and a thing that is gone.
 */
export function modulesFor(house: DemoHouse): Layer {
  if (house.id === "family") return { modules: FAMILY_MODULES };
  const of = (domain: string, ...classes: unknown[]) =>
    house.entities
      .filter(
        ({ domain: is, state }) =>
          is === domain &&
          (classes.length === 0 || classes.includes(state?.attributes.get("device_class"))),
      )
      .map(({ id }) => id);
  const rows: Record<string, unknown> = Object.create(null);
  const row = (key: string, entity: string | undefined, more: Layer = {}) => {
    if (entity !== undefined) rows[key] = { entity, ...more };
  };
  row("robot", of("vacuum")[0], { open: "room" });
  row("music", of("media_player")[0], { open: "room" });
  row("music2", of("media_player")[1], { open: "room" });
  row("heating", of("climate")[0], { open: "climate" });
  const [select] = of("select");
  const state = house.entities.find(({ id }) => id === select)?.state?.value;
  row("program", select, { is: [state ?? "on"], title: "Washing machine", icon: "washer" });
  row("warm", of("sensor", "temperature")[0], { above: 0, open: "details" });
  row("door", of("binary_sensor", "door", "window", "opening")[0], { open: "security" });
  row("gone", "sensor.demo_that_is_gone", { is: ["run"], title: "Dishwasher" });
  return {
    modules: {
      media: { on: true },
      greeting: { on: true, weather: of("weather") },
      now: { on: true, lamps: true, rows },
      controls: {
        on: true,
        items: [
          ...of("climate").slice(0, 1),
          ...of("media_player").slice(0, 1),
          ...of("cover", "garage"),
        ],
        lamps: true,
      },
    },
  };
}
