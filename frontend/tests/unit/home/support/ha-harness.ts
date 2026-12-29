// Puts the real source behind a fake Home Assistant, as the harness of the shared contract test.
import { createManualClock, type ManualClock } from "../../../../demo/clock.ts";
import type { DemoHouse } from "../../../../demo/types.ts";
import type { PageVisibility } from "../../../../src/home/ha/page.ts";
import { createHaSource, type HaSource } from "../../../../src/home/ha/source.ts";
import type { HarnessTargets, HomeSourceHarness } from "../home-source-contract.ts";
import { createFakeHass, type FakeHass } from "./fake-hass.ts";

/** A whole hour, so the history of the fake and the contract line up. */
export const NOW = 1_800_000_000_000;

/** A page that a test can hide and show. */
export interface TestPage extends PageVisibility {
  hide(): void;
  show(): void;
}

export function createTestPage(): TestPage {
  let visible = true;
  const listeners = new Set<() => void>();
  return {
    visible: () => visible,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    hide() {
      visible = false;
      for (const listener of Array.from(listeners)) listener();
    },
    show() {
      visible = true;
      for (const listener of Array.from(listeners)) listener();
    },
  };
}

export interface HaHarness extends HomeSourceHarness {
  readonly source: HaSource;
  readonly fake: FakeHass;
  readonly clock: ManualClock;
  readonly page: TestPage;
  /** Gives the source the first `hass`, as the panel does when Home Assistant sets it. */
  start(): void;
}

/** Lets promises that are already settled run their callbacks. */
export async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

export function createHaHarness(house: DemoHouse, targets: HarnessTargets | null): HaHarness {
  const clock = createManualClock(NOW);
  const page = createTestPage();
  const source = createHaSource(clock, page);
  const fake = createFakeHass(house, () => clock.now());
  let started = false;
  const start = () => {
    started = true;
    source.update(fake.hass());
  };
  fake.onChange = (hass) => {
    if (started) source.update(hass);
  };
  return {
    source,
    fake,
    clock,
    page,
    start,
    async settle() {
      if (!started) start();
      // The new data after a reconnect arrives when the world gets to it.
      if (fake.awaitingStates) fake.replaceStates();
      await flush();
    },
    async dropConnection() {
      fake.disconnect();
      await flush();
    },
    async restoreConnection() {
      fake.reconnect();
      await flush();
    },
    now: () => clock.now(),
    serverTime: () => fake.serverTime(),
    targets,
    dispose: () => source.dispose(),
  };
}
