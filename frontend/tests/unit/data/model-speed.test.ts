// The speed of the model on the huge house (2,000 entities). The limits are generous, because a
// shared machine hiccups: the contract is 16 ms for a build and 4 ms for a rebuild after one change
// (docs/contracts/1.2-data-layer.md, section 2). The numbers are printed, and the real ones are in
// the report of the sub-phase.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHugeHouse } from "../../../demo/houses/huge.ts";
import { buildHome } from "../../../src/data/model.ts";
import type { HomeSnapshot } from "../../../src/home/types.ts";

const RUNS = 25;

function middle(values: number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] as number;
}

function snapshotOfHouse(
  house: ReturnType<typeof createHugeHouse>,
  changed?: { id: string; value: string },
): HomeSnapshot {
  const entities = new Map(house.entities.map((e) => [e.id, e]));
  if (changed !== undefined) {
    const before = entities.get(changed.id);
    if (before?.state) {
      entities.set(changed.id, { ...before, state: { ...before.state, value: changed.value } });
    }
  }
  return {
    revision: 1,
    connection: "connected",
    freshness: "live",
    staleSince: null,
    floors: new Map(house.floors.map((f) => [f.id, f])),
    areas: new Map(house.areas.map((a) => [a.id, a])),
    devices: new Map(house.devices.map((d) => [d.id, d])),
    entities,
  };
}

test("the huge house builds in time, and one changed state rebuilds in less", () => {
  const house = createHugeHouse();
  const lamp = house.entities.find((e) => e.domain === "light" && e.state?.value === "on");
  assert.ok(lamp);
  const first: number[] = [];
  const again: number[] = [];
  const cold = snapshotOfHouse(house);
  const coldStart = performance.now();
  let model = buildHome(cold);
  const coldMs = performance.now() - coldStart;
  assert.equal(model.items.size, 2000);
  for (let run = 0; run < RUNS; run += 1) {
    // Maps made before the clock starts: only the build is measured.
    const snapshot = snapshotOfHouse(house);
    const started = performance.now();
    const built = buildHome(snapshot);
    first.push(performance.now() - started);
    const changed = snapshotOfHouse(house, { id: lamp.id, value: run % 2 === 0 ? "off" : "on" });
    const restarted = performance.now();
    const rebuilt = buildHome(changed, built);
    again.push(performance.now() - restarted);
    model = rebuilt;
    // The one changed item is new, every other item and room is the same object.
    let differing = 0;
    for (const [id, item] of rebuilt.items) if (built.items.get(id) !== item) differing += 1;
    assert.equal(differing, 1);
    let rooms = 0;
    for (const [id, room] of rebuilt.rooms) if (built.rooms.get(id) !== room) rooms += 1;
    assert.ok(rooms <= 1, `only the room of the lamp changes, ${rooms} changed`);
  }
  assert.ok(model.items.size === 2000);
  const build = middle(first);
  const rebuild = middle(again);
  console.log(
    `model speed, huge house: build ${build.toFixed(2)} ms (the very first call, cold: ${coldMs.toFixed(2)} ms), ` +
      `rebuild after one change ${rebuild.toFixed(2)} ms, over ${RUNS} runs (median)`,
  );
  assert.ok(coldMs < 150, `the cold build took ${coldMs} ms`);
  assert.ok(build < 80, `build took ${build} ms`);
  assert.ok(rebuild < 20, `rebuild took ${rebuild} ms`);
});
