// Entry of the demo page: a house and a fake connection on a plain page, with
// no Home Assistant. `search` is `location.search`, for example
// `?house=huge&network=slow`. Nothing here makes a request: every file is
// served by the page's own origin and the house is invented data.
import { systemClock } from "./clock.ts";
import { createDefaultHouse } from "./houses/default.ts";
import { createEmptyHouse } from "./houses/empty.ts";
import { createHostileHouse } from "./houses/hostile.ts";
import { createHugeHouse } from "./houses/huge.ts";
import { createSmallHouse } from "./houses/small.ts";
import { addPageStyle, renderHome } from "./page.ts";
import { parseDemoParams } from "./params.ts";
import { createDemoSource } from "./source.ts";
import type { DemoHouse, DemoHouseId } from "./types.ts";

const HOUSES: Readonly<Record<DemoHouseId, () => DemoHouse>> = {
  default: createDefaultHouse,
  small: createSmallHouse,
  empty: createEmptyHouse,
  huge: () => createHugeHouse(),
  hostile: createHostileHouse,
};

/** Never throws for an address: an unknown house or network falls back to the default. */
export function mountDemo(root: HTMLElement, search: string): void {
  const params = parseDemoParams(search);
  const house = HOUSES[params.house]();
  const source = createDemoSource(house, params.network, systemClock);
  addPageStyle();
  // floor-ok: subscribe is our own HomeSource method, not the browser one
  source.subscribe((home) => renderHome(root, params, home));
}
