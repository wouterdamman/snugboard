// Entry of the demo page: a house and a fake connection on a plain page, with
// no Home Assistant. `search` is `location.search`, for example
// `?house=huge&network=slow`. Nothing here makes a request: every file is
// served by the page's own origin and the house is invented data.
import { render } from "lit";
import { keepEditor } from "../src/app/kept-editor.ts";
import { renderLoadFailure } from "../src/cards/load-failure.ts";
import { DEMO_START, systemClock } from "./clock.ts";
import { createDefaultHouse } from "./houses/default.ts";
import { createEmptyHouse } from "./houses/empty.ts";
import { createHugeHouse } from "./houses/huge.ts";
import { addPageStyle, renderHome } from "./page.ts";
import {
  addressQuery,
  BAR_KEYS,
  choicesQuery,
  parseAddress,
  parseDemoParams,
  QUIET_KEYS,
} from "./params.ts";
import { DemoRoot } from "./root.ts";
import { LATER_LAYERS } from "./settings.ts";
import { createDemoSource } from "./source.ts";
import { demoStrings } from "./strings.ts";
import type { DemoHouse, DemoHouseId } from "./types.ts";

/**
 * The houses, by id. The hostile and the small one are for tests and trials, so a normal visit does
 * not download them: each is a file of its own, fetched when it is asked for.
 */
const HOUSES: Partial<Record<DemoHouseId, () => DemoHouse>> = {
  default: createDefaultHouse,
  empty: createEmptyHouse,
  huge: () => createHugeHouse(),
};

const LATER: Partial<Record<DemoHouseId, () => Promise<() => DemoHouse>>> = {
  small: () => import("./houses/small.ts").then((file) => file.createSmallHouse),
  family: () => import("./houses/family.ts").then((file) => file.createFamilyHouse),
  hostile: () => import("./houses/hostile.ts").then((file) => file.createHostileHouse),
};

/** Counts the draws, so that a house that arrives late never replaces a newer choice. */
let drawing = 0;

let stop: (() => void) | null = null;
/** The page that is drawn now, so that the back button can change only the room. */
let current: { readonly search: string; readonly page: DemoRoot } | null = null;

function sameChoices(a: string, b: string): boolean {
  const left = parseDemoParams(a);
  const right = parseDemoParams(b);
  return [...BAR_KEYS, ...(Object.keys(QUIET_KEYS) as (keyof typeof QUIET_KEYS)[])].every(
    (key) => left[key] === right[key],
  );
}

/** Fetches a file of the demo, then draws the page again. Says so while it waits or fails. */
function fetchFirst(
  root: HTMLElement,
  search: string,
  file: () => Promise<unknown>,
  language: "en" | "nl",
) {
  const mine = drawing;
  const box = document.createElement("div");
  root.textContent = "";
  root.appendChild(box);
  render(demoStrings(language).roomLoading, box);
  file().then(
    () => {
      if (mine === drawing) draw(root, search);
    },
    () => {
      if (mine === drawing)
        render(
          renderLoadFailure(language, () => draw(root, search)),
          box,
        );
    },
  );
}

function draw(root: HTMLElement, search: string): void {
  stop?.();
  stop = null;
  current = null;
  drawing += 1;
  const params = parseDemoParams(search);
  const create = HOUSES[params.house];
  if (!create) {
    document.documentElement.lang = params.lang;
    const id = params.house;
    const file = async () => {
      const load = LATER[id];
      if (load) HOUSES[id] = await load();
    };
    fetchFirst(root, search, file, params.lang);
    return;
  }
  const more = /^(controls|remote|media|energy.*)$/.test(params.settings);
  if ((more || params.settings === "modules") && LATER_LAYERS.name !== params.settings) {
    document.documentElement.lang = params.lang;
    const file = async () => {
      if (params.settings === "controls") {
        const { controlsFor, NOT_ASKED, withControls } = await import("./controls.ts");
        Object.assign(LATER_LAYERS, {
          later: controlsFor,
          house: withControls,
          safety: { not_asked: NOT_ASKED },
        });
      } else if (params.settings === "media") {
        const { mediaFor, REMOTE_SAFETY, withSpeakers } = await import("./controls.ts");
        Object.assign(LATER_LAYERS, {
          later: mediaFor,
          house: withSpeakers,
          safety: REMOTE_SAFETY,
        });
      } else if (/^energy/.test(params.settings)) {
        const { energyFor, withEnergy } = await import("./energy.ts");
        const { settings } = params;
        Object.assign(LATER_LAYERS, {
          later: (house: DemoHouse) => energyFor(house, settings),
          house: (house: DemoHouse) => withEnergy(house, DEMO_START, settings),
          // One charger that asks first.
          safety: settings === "energy-own" ? { deliberate: ["select.demo_e_mode"] } : {},
        });
      } else if (more) {
        const { REMOTE_SAFETY, remotesFor, withRemotes } = await import("./controls.ts");
        Object.assign(LATER_LAYERS, {
          later: remotesFor,
          house: withRemotes,
          safety: REMOTE_SAFETY,
        });
      } else {
        LATER_LAYERS.later = (await import("./modules.ts")).modulesFor;
      }
      LATER_LAYERS.name = params.settings;
    };
    fetchFirst(root, search, file, params.lang);
    return;
  }
  const house = (more && LATER_LAYERS.house?.(create())) || create();
  // Another house has other rooms: a draft does not go along.
  keepEditor(null);
  const source = createDemoSource(house, params.network, systemClock, params);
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
  page.address = parseAddress(search);
  // A choice changes the address and draws the page again. The page is never reloaded.
  page.navigate = (next) => {
    history.pushState(null, "", next);
    draw(root, next);
  };
  // Opening another page is a new history entry; the houses and the connection stay as they are.
  page.pushAddress = (open) => {
    const next = choicesQuery(params);
    addressQuery(next, open);
    const address = `?${next.toString()}`;
    history.pushState(null, "", address);
    if (current) current = { search: address, page };
  };
  root.appendChild(page);
  current = { search, page };
  // floor-ok: subscribe is our own HomeSource method, not the browser one
  source.subscribe((home) => {
    page.home = home;
  });
}

/**
 * Never throws for an address: an unknown house or network falls back to the default.
 * `?view=list` shows the plain list of every name, the default is the room tiles.
 * `?room=<id>` opens a room and `?page=lamps` another page. The back button works: the page is drawn
 * again for the address it returns to, and only the room changes when nothing else did.
 */
export function mountDemo(root: HTMLElement, search: string): void {
  draw(root, search);
  window.addEventListener("popstate", () => {
    const now = location.search;
    if (current && sameChoices(current.search, now)) {
      current = { search: now, page: current.page };
      current.page.show(parseAddress(now));
      return;
    }
    draw(root, now);
  });
}
