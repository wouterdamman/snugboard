// One icon for each kind, for the fallback card. A card with its own states picks
// its icons itself. Names are ours (src/icons).
import type { ItemKind } from "../../data/kinds.ts";
import type { IconName } from "../../icons/icons.ts";

export const KIND_ICONS: Readonly<Record<ItemKind, IconName>> = {
  light: "light",
  light_group: "light",
  switch: "toggle-off",
  cover: "blinds",
  garage_door: "garage",
  gate: "gate",
  door: "door-closed",
  window: "window",
  motion: "motion",
  temperature: "temperature",
  humidity: "humidity",
  climate: "temperature",
  media: "music",
  camera: "camera",
  lock: "lock",
  alarm_panel: "shield",
  fan: "fan",
  vacuum: "vacuum",
  battery: "battery",
  smoke: "smoke",
  co: "co",
  gas: "gas",
  heat: "heat",
  water_leak: "leak",
  valve: "valve",
  siren: "siren",
  control: "other",
  other: "other",
};
