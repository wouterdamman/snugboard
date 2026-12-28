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
import { DemoRoot } from "./root.ts";
import { createDemoSource } from "./source.ts";
import type { DemoHouse, DemoHouseId } from "./types.ts";

const HOUSES: Readonly<Record<DemoHouseId, () => DemoHouse>> = {
  default: createDefaultHouse,
  small: createSmallHouse,
  empty: createEmptyHouse,
  huge: () => createHugeHouse(),
  hostile: createHostileHouse,
};

let stop: (() => void) | null = null;

function draw(root: HTMLElement, search: string): void {
  stop?.();
  const params = parseDemoParams(search);
  const house = HOUSES[params.house]();
  const source = createDemoSource(house, params.network, systemClock);
  // floor-ok: dispose is our own DemoSource method, not the browser one
  stop = () => source.dispose();
  document.documentElement.lang = params.lang;
  addPageStyle(params.view);
  root.textContent = "";
  if (params.view === "list") {
    // floor-ok: subscribe is our own HomeSource method, not the browser one
    source.subscribe((home) => renderHome(root, params, home));
    return;
  }
  const page = new DemoRoot();
  page.theme = params.theme;
  page.params = params;
  page.source = source;
  // A choice changes the address and draws the page again. The page is never reloaded.
  page.navigate = (next) => {
    history.pushState(null, "", next);
    draw(root, next);
  };
  root.appendChild(page);
  // floor-ok: subscribe is our own HomeSource method, not the browser one
  source.subscribe((home) => {
    page.home = home;
  });
}

/**
 * Never throws for an address: an unknown house or network falls back to the default.
 * `?view=list` shows the plain list of every name, the default is the room tiles. The back button
 * works: the page is drawn again for the address it returns to.
 */
export function mountDemo(root: HTMLElement, search: string): void {
  draw(root, search);
  window.addEventListener("popstate", () => draw(root, location.search));
}
