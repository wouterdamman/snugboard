// Small snapshots for the tests of the model. Invented ids and names only.
import type {
  Area,
  Device,
  Entity,
  EntityCategory,
  Floor,
  HomeSnapshot,
} from "../../../../src/home/types.ts";

export const NOW = 1_800_000_000_000;

export interface EntityOptions {
  readonly name?: string;
  readonly deviceId?: string | null;
  readonly areaId?: string | null;
  readonly hidden?: boolean;
  readonly category?: EntityCategory | null;
  /** No state at all: the registry lists the entity but Home Assistant has none. */
  readonly noState?: boolean;
  /** The integration that it comes from. */
  readonly platform?: string | undefined;
}

/** An entity with the state `value`. "unavailable" and "unknown" get their availability. */
export function entity(
  id: string,
  value = "on",
  attributes: Readonly<Record<string, unknown>> = {},
  options: EntityOptions = {},
): Entity {
  const availability =
    value === "unavailable" ? "unavailable" : value === "unknown" ? "unknown" : "available";
  return {
    id,
    domain: id.split(".")[0] as string,
    name: options.name ?? id,
    deviceId: options.deviceId ?? null,
    areaId: options.areaId ?? null,
    hidden: options.hidden ?? false,
    category: options.category ?? null,
    registered: true,
    ...(options.platform === undefined ? {} : { platform: options.platform }),
    iconName: null,
    state: options.noState
      ? null
      : { value, availability, attributes: new Map(Object.entries(attributes)), lastChanged: NOW },
  };
}

export function area(id: string, over: Partial<Area> = {}): Area {
  return {
    id,
    name: id,
    floorId: null,
    temperatureEntityId: null,
    humidityEntityId: null,
    ...over,
  };
}

export function floor(id: string, level: number | null = null, name = id): Floor {
  return { id, name, level };
}

export function device(id: string, areaId: string | null = null): Device {
  return { id, name: id, areaId };
}

export interface SnapshotParts {
  readonly floors?: readonly Floor[];
  readonly areas?: readonly Area[];
  readonly devices?: readonly Device[];
  readonly entities?: readonly Entity[];
  readonly freshness?: HomeSnapshot["freshness"];
  readonly revision?: number;
}

function indexed<T extends { readonly id: string }>(list: readonly T[] = []): Map<string, T> {
  return new Map(list.map((item) => [item.id, item]));
}

export function snapshotOf(parts: SnapshotParts = {}): HomeSnapshot {
  const freshness = parts.freshness ?? "live";
  return {
    revision: parts.revision ?? 1,
    connection: "connected",
    freshness,
    staleSince: freshness === "stale" ? NOW : null,
    floors: indexed(parts.floors),
    areas: indexed(parts.areas),
    devices: indexed(parts.devices),
    entities: indexed(parts.entities),
  };
}
