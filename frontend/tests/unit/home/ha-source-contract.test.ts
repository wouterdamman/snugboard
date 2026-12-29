// The real source passes the same contract test as the demo source, on the demo houses, behind a
// fake Home Assistant that behaves like the real one (support/fake-hass.ts).
import { createDefaultHouse } from "../../../demo/houses/default.ts";
import { createEmptyHouse } from "../../../demo/houses/empty.ts";
import { createHostileHouse } from "../../../demo/houses/hostile.ts";
import { createHugeHouse } from "../../../demo/houses/huge.ts";
import { createSmallHouse } from "../../../demo/houses/small.ts";
import type { DemoHouse } from "../../../demo/types.ts";
import type { Entity } from "../../../src/home/types.ts";
import { defineHomeSourceContract, type HarnessTargets } from "./home-source-contract.ts";
import { createHaHarness } from "./support/ha-harness.ts";

defineHomeSourceContract("real source, default house", () =>
  createHaHarness(createDefaultHouse(), {
    routine: "light.living_room_ceiling",
    deliberate: "lock.front_door",
    numeric: "sensor.living_room_temperature",
    spans: "light.living_room_ceiling",
    group: "group.all_lights",
    garage: "cover.garage_door",
    alarm: "alarm_control_panel.home",
    scene: "scene.good_night",
  }),
);

defineHomeSourceContract("real source, small house", () =>
  createHaHarness(createSmallHouse(), {
    routine: "light.living_room_lamp",
    deliberate: "lock.door_lock",
    numeric: "sensor.living_room_temperature",
    spans: "light.living_room_lamp",
    group: "group.all_lights",
    garage: "cover.garage_door",
    alarm: "alarm_control_panel.home",
    scene: "scene.good_night",
  }),
);

defineHomeSourceContract(
  "real source, empty house",
  () => createHaHarness(createEmptyHouse(), null),
  {
    targets: false,
  },
);

defineHomeSourceContract("real source, hostile house", () =>
  createHaHarness(createHostileHouse(), {
    routine: "light.helper_lamp",
    deliberate: "lock.helper_lock",
    numeric: "sensor.helper_temperature",
    spans: "light.helper_lamp",
    group: "group.helper_group",
    garage: "cover.helper_garage",
    alarm: "alarm_control_panel.helper_alarm",
    scene: "scene.helper_scene",
  }),
);

const available = (e: Entity) => e.state !== null && e.state.availability === "available";

function targetsOf(house: DemoHouse): HarnessTargets {
  const find = (matches: (e: Entity) => boolean): string => {
    const found = house.entities.find(matches);
    if (found === undefined) throw new Error("the huge house has no such entity");
    return found.id;
  };
  const light = find(
    (e) =>
      e.domain === "light" && available(e) && (e.state?.value === "on" || e.state?.value === "off"),
  );
  return {
    routine: light,
    deliberate: find(
      (e) =>
        e.domain === "lock" &&
        available(e) &&
        (e.state?.value === "locked" || e.state?.value === "unlocked"),
    ),
    numeric: find(
      (e) =>
        e.domain === "sensor" &&
        available(e) &&
        e.state?.attributes.get("device_class") === "temperature",
    ),
    spans: light,
    group: find((e) => e.domain === "group"),
    garage: find(
      (e) =>
        e.domain === "cover" &&
        available(e) &&
        e.state?.attributes.get("device_class") === "garage" &&
        (e.state?.value === "open" || e.state?.value === "closed"),
    ),
    alarm: find((e) => e.domain === "alarm_control_panel" && available(e)),
    scene: find((e) => e.domain === "scene"),
  };
}

defineHomeSourceContract("real source, huge house", () => {
  const house = createHugeHouse();
  return createHaHarness(house, targetsOf(house));
});
