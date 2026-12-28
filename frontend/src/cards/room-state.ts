// What a room tile shows, worked out from a snapshot. Pure functions, no DOM. Every name and
// state in the snapshot is hostile input: this file only compares and counts, it never builds
// markup or styles from them.
import type { StateName } from "../design/states.ts";
import type { Entity, HomeSnapshot } from "../home/types.ts";

/** The states a room tile can be in, without focus (focus belongs to the person, not the room). */
export type RoomState = Exclude<StateName, "focus">;

export interface RoomSummary {
  readonly state: RoomState;
  /** Name of the area. Empty when the area is missing. */
  readonly name: string;
  readonly temperature: number | null;
  readonly humidity: number | null;
  readonly lightsOn: number;
  readonly lightIds: readonly string[];
  readonly connection: HomeSnapshot["connection"];
  readonly freshness: HomeSnapshot["freshness"];
}

const ALARM_CLASSES = ["smoke", "carbon_monoxide", "gas", "heat"];
const OPEN_CLASSES = ["door", "window", "opening"];

function deviceClass(entity: Entity): string {
  return String(entity.state?.attributes.get("device_class") ?? "");
}

function numberOf(entity: Entity | undefined): number | null {
  if (entity?.state === null || entity === undefined) return null;
  if (entity.state.availability !== "available") return null;
  const value = Number(entity.state.value);
  return Number.isFinite(value) ? value : null;
}

/** The entities of one area. The entity's own area wins over the area of its device. */
export function entitiesOfArea(home: HomeSnapshot, areaId: string): Entity[] {
  const found: Entity[] = [];
  home.entities.forEach((entity) => {
    const area =
      entity.areaId ?? (entity.deviceId ? home.devices.get(entity.deviceId)?.areaId : null);
    if (area === areaId && !entity.hidden && entity.category === null) found.push(entity);
  });
  return found;
}

export function summariseRoom(home: HomeSnapshot | undefined, areaId: string): RoomSummary {
  const base = {
    name: "",
    temperature: null,
    humidity: null,
    lightsOn: 0,
    lightIds: [] as readonly string[],
  };
  if (home === undefined || home.freshness === "loading") {
    return {
      ...base,
      state: "loading",
      connection: home?.connection ?? "offline",
      freshness: "loading",
    };
  }
  const area = home.areas.get(areaId);
  const entities = entitiesOfArea(home, areaId);
  const lights = entities.filter((e) => e.domain === "light");
  const lightsOn = lights.filter(
    (e) => e.state?.value === "on" && e.state.availability === "available",
  );
  const common = {
    name: area?.name ?? "",
    temperature: numberOf(
      area?.temperatureEntityId ? home.entities.get(area.temperatureEntityId) : undefined,
    ),
    humidity: numberOf(
      area?.humidityEntityId ? home.entities.get(area.humidityEntityId) : undefined,
    ),
    lightsOn: lightsOn.length,
    lightIds: lights.map((e) => e.id),
    connection: home.connection,
    freshness: home.freshness,
  };

  let state: RoomState;
  const live = entities.filter((e) => e.state !== null && e.state.availability === "available");
  const sensors = entities.filter((e) => e.domain === "binary_sensor");
  if (area === undefined || entities.length === 0) state = "empty";
  else if (sensors.some((e) => e.state?.value === "on" && ALARM_CLASSES.includes(deviceClass(e))))
    state = "alarm";
  else if (live.length === 0) state = "unavailable";
  else if (sensors.some((e) => e.state?.value === "on" && OPEN_CLASSES.includes(deviceClass(e))))
    state = "attention";
  else if (lightsOn.length > 0) state = "on";
  else state = "off";
  return { ...common, state };
}

/** Only lights are switched from a tile. Locks, covers and alarm panels are shown, never toggled. */
export function switchableLights(summary: RoomSummary): readonly string[] {
  return summary.lightIds.filter((id) => id.startsWith("light."));
}
