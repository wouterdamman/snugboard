// Drives the Snugboard panel in Chromium for tests/container/test_live_panel.py.
//
// It is a helper, not a test: pytest owns the Home Assistant container and every assertion about
// Home Assistant, this program only owns the browser. The two talk in JSON lines: one request per
// line on stdin, one answer per line on stdout, in the same order.
//
//   request  {"id": 1, "cmd": "waitFreshness", "value": "live", "timeoutMs": 60000, ...}
//   answer   {"id": 1, "ok": true, "result": ...}  or  {"id": 1, "ok": false, "error": "..."}
//
// Commands: open, waitFreshness, waitState, snapshot, call, history, showPage, goBack, tapLock,
// report, close. The last three taps go through the page itself, like a person.
// `call` with `confirm: true` sends the call with a confirmation, like the card does after a person
// confirmed (see confirmLikeTheCard below): for the answers that a card does not show.
// `node live_panel_driver.mjs --check` launches and closes Chromium and says whether it works.
//
// Rules this file keeps:
// - stdout carries only protocol lines. Everything else goes to stderr.
// - A token never leaves this process: every line that is written is scrubbed first.
// - Every wait has a limit, and its message says what was expected and what was seen.
// - The product code is untouched. The panel's source is a TypeScript-private field (`source` in
//   frontend/src/panel.ts); the minified bundle keeps that name (esbuild minifies without
//   mangling properties, scripts/build.mjs), so the page script reads `element.source`.

import { createInterface } from "node:readline";
import { chromium } from "@playwright/test";

// Chromium may print things to stdout through our own code paths. Keep stdout for the protocol.
console.log = (...parts) => console.error(...parts);

const secrets = new Set();
const scrub = (text) => {
  let result = String(text);
  for (const secret of secrets) result = result.split(secret).join("***");
  return result;
};
const reply = (message) => process.stdout.write(`${scrub(JSON.stringify(message))}\n`);
const fail = (message) => {
  throw new Error(message);
};

// The bundle is served from this path (custom_components/snugboard/const.py, STATIC_URL_PATH).
// A request, console message or error that came from a script under it is "ours".
const OUR_PATH = "/snugboard_static/";
const LOCAL_PROTOCOLS = new Set(["data:", "blob:", "about:"]);

const state = {
  browser: null,
  context: null,
  page: null,
  origin: null,
  openedAt: 0,
  loads: 0,
  pageErrors: [],
  consoleErrors: [],
  outside: [],
  outsideFromBundle: [],
};

const short = (text, size = 300) => scrub(String(text)).slice(0, size);
const parse = (url) => {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
};
const isLocal = (url) => {
  const parsed = parse(url);
  return (
    parsed !== undefined && (LOCAL_PROTOCOLS.has(parsed.protocol) || parsed.origin === state.origin)
  );
};
// A request's initiator names the script that started it. async stack traces are on, so a
// request after an `await` still names the script.
const startedByBundle = (initiator) => {
  if (!initiator) return false;
  if (String(initiator.url ?? "").includes(OUR_PATH)) return true;
  for (let stack = initiator.stack; stack; stack = stack.parent) {
    if (stack.callFrames?.some((frame) => String(frame.url ?? "").includes(OUR_PATH))) return true;
  }
  return false;
};

// ---- page side ---------------------------------------------------------------------------
// These functions run inside the page. They may only use their arguments and the page's globals.

/** Keeps a log of `data-freshness` and a handle on the panel, on window, for the other commands. */
function attachProbe({ element, marker, create }) {
  const existing = window.__snugboardLiveTest;
  if (existing === undefined && !create) return "missing";
  const T = (window.__snugboardLiveTest ??= {
    marker,
    element: null,
    log: [],
    current: "none",
    replaced: 0,
    observer: null,
    read: null,
  });
  if (T.element === element) return "same";
  if (T.element) T.replaced += 1;
  T.observer?.disconnect();
  T.element = element;
  const note = () => {
    // On the frame of the panel (frontend/src/app/shell.ts).
    const frame = element.shadowRoot?.querySelector("[data-freshness]");
    const value = frame ? (frame.getAttribute("data-freshness") ?? "none") : "none";
    if (value !== T.current) {
      T.current = value;
      T.log.push({ at: Date.now(), value });
    }
  };
  T.observer = new MutationObserver(note);
  if (element.shadowRoot) {
    T.observer.observe(element.shadowRoot, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-freshness"],
    });
  }
  // The first snapshot of the panel's own source, through its public subscribe.
  T.read = () =>
    new Promise((resolve, reject) => {
      const source = element.source;
      if (!source) {
        reject(new Error("the panel has no source (it is not connected to the page)"));
        return;
      }
      const timer = setTimeout(
        () => reject(new Error("the source gave no snapshot within 5 seconds")),
        5000,
      );
      let done = false;
      let off = null;
      off = source.subscribe((home) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (off) off();
        resolve(home);
      });
    });
  note();
  return "attached";
}

function summarize({ ids }) {
  return window.__snugboardLiveTest.read().then((home) => ({
    freshness: home.freshness,
    connection: home.connection,
    revision: home.revision,
    staleSince: home.staleSince,
    timeZone: home.timeZone,
    serverNow: window.__snugboardLiveTest.element.source.serverNow(),
    browserNow: Date.now(),
    entityCount: home.entities.size,
    roomsOrder: home.settings ? Array.from(home.settings.roomsOrder) : null,
    entities: Object.fromEntries(
      ids.map((id) => {
        const entity = home.entities.get(id);
        if (!entity) return [id, null];
        return [
          id,
          {
            domain: entity.domain,
            registered: entity.registered,
            state: entity.state ? entity.state.value : null,
            availability: entity.state ? entity.state.availability : null,
            attributes: entity.state ? Object.fromEntries(entity.state.attributes) : null,
          },
        ];
      }),
    ),
  }));
}

function entityHasState({ id, value }) {
  return window.__snugboardLiveTest
    .read()
    .then((home) => home.entities.get(id)?.state?.value === value);
}

async function callSource({ action, confirm }) {
  // A lock, an alarm panel, a valve or a siren is only called with a confirmation: a
  // DeliberateIntent (frontend/src/home/types.ts) that the confirmation step of a card makes with
  // `createDeliberateIntent` (frontend/src/home/deliberate.ts) when a person confirms. The shape is
  // the one that function makes: a new `id` for every confirmation, the entity, the service, a
  // frozen copy of the data, and `confirmedAt` in milliseconds on the clock of the browser. The
  // bundle is minified and exports no function, so this builds the same object by hand. It lives
  // inside callSource because only this function is sent to the page.
  //
  // `tapLock` goes through the card and its dialog. This stays for what a card does not show: the
  // exact answer to a wrong code and to a code of the wrong shape.
  const confirmLikeTheCard = (call) => {
    window.__snugboardLiveConfirmations = (window.__snugboardLiveConfirmations ?? 0) + 1;
    const now = Date.now();
    return {
      id: `live-${now}-${window.__snugboardLiveConfirmations}`,
      entityId: call.entityId,
      service: call.service,
      ...(call.data === undefined ? {} : { data: Object.freeze({ ...call.data }) }),
      confirmedAt: now,
    };
  };
  try {
    if (confirm) action = { ...action, deliberate: confirmLikeTheCard(action) };
    await window.__snugboardLiveTest.element.source.call(action);
    return { done: true };
  } catch (error) {
    return {
      done: false,
      code: error && typeof error.code === "string" ? error.code : null,
      name: error && typeof error.name === "string" ? error.name : null,
      message: String(error && error.message).slice(0, 200),
    };
  }
}

async function historySource({ entityId, windowMs, shape, buckets }) {
  const end = Date.now();
  try {
    const result = await window.__snugboardLiveTest.element.source.history({
      entityId,
      start: end - windowMs,
      end,
      shape,
      ...(buckets === undefined ? {} : { buckets }),
    });
    return { done: true, result };
  } catch (error) {
    return {
      done: false,
      code: error && typeof error.code === "string" ? error.code : null,
      message: String(error && error.message).slice(0, 200),
    };
  }
}

// ---- node side ---------------------------------------------------------------------------

const need = (value, name) => {
  if (value === undefined || value === null || value === "") fail(`${name} is missing`);
  return value;
};

/** Re-finds the panel (it may have been replaced) and attaches the probe to it. */
async function ensurePanel(timeoutMs) {
  if (!state.page) fail("open the page first");
  const handle = await state.page
    .locator("snugboard-panel")
    .elementHandle({ timeout: timeoutMs })
    .catch((error) =>
      fail(
        `the panel element <snugboard-panel> is not in the page (page: ${state.page.url()}): ${short(error.message, 120)}`,
      ),
    );
  try {
    const result = await state.page.evaluate(attachProbe, {
      element: handle,
      marker: null,
      create: false,
    });
    if (result === "missing") {
      fail(
        "the page was reloaded or navigated: the marker that was set on window after the first load is gone",
      );
    }
  } finally {
    await handle.dispose();
  }
}

async function open(args) {
  if (state.browser) fail("open was already called");
  const baseUrl = need(args.baseUrl, "baseUrl");
  const origin = parse(baseUrl)?.origin;
  if (!origin || parse(baseUrl).hostname !== "127.0.0.1") {
    fail("baseUrl must be an http address on 127.0.0.1");
  }
  const accessToken = need(args.accessToken, "accessToken");
  const refreshToken = need(args.refreshToken, "refreshToken");
  const expiresIn = need(args.expiresIn, "expiresIn");
  for (const secret of [accessToken, refreshToken]) if (secret.length >= 8) secrets.add(secret);
  const timeoutMs = args.timeoutMs ?? 60000;
  state.origin = origin;
  state.openedAt = Date.now();

  state.browser = await chromium.launch({ headless: true });
  // A service worker could answer requests without context.route seeing them.
  state.context = await state.browser.newContext({ baseURL: origin, serviceWorkers: "block" });
  state.context.setDefaultTimeout(timeoutMs);

  // Login. Home Assistant's frontend reads its tokens from localStorage "hassTokens" at start
  // (frontend src/common/auth/token_storage.ts, loadTokens) and uses them when their `hassUrl`
  // equals `${location.protocol}//${location.host}` (src/entrypoints/core.ts, authOptions; the
  // value is __HASS_URL__ in build-scripts/bundle.cjs). The format is AuthData of
  // home-assistant-js-websocket (lib/auth.ts): hassUrl, clientId, expires (ms since the epoch),
  // refresh_token, access_token, expires_in; clientId is `${origin}/`, which is the client_id the
  // harness used for this login. This is more robust than typing into the login form: that is a
  // chain of web components that changes between Home Assistant versions, while this storage
  // format is the contract between the frontend and the library. If the tokens are not accepted
  // the page ends on /auth/authorize and the error below says so.
  const tokens = {
    hassUrl: origin,
    clientId: `${origin}/`,
    expires: Date.now() + expiresIn * 1000,
    refresh_token: refreshToken,
    access_token: accessToken,
    expires_in: expiresIn,
  };
  await state.context.addInitScript((stored) => {
    // Only when nothing is stored: a later page load must keep tokens that the frontend refreshed.
    if (!window.localStorage.getItem("hassTokens")) {
      window.localStorage.setItem("hassTokens", JSON.stringify(stored));
    }
  }, tokens);

  // Nothing leaves the machine: a request to any other origin is recorded and aborted.
  await state.context.route("**/*", (route, request) => {
    if (isLocal(request.url())) return route.fallback();
    state.outside.push({ url: short(request.url(), 200), type: request.resourceType() });
    return route.abort("blockedbyclient");
  });
  // Only a WebSocket to another host is intercepted, so the one to Home Assistant is not proxied.
  await state.context.routeWebSocket(
    (url) => url.origin.replace(/^ws/, "http") !== state.origin,
    (socket) => {
      state.outside.push({ url: short(socket.url(), 200), type: "websocket" });
      socket.close();
    },
  );

  const page = await state.context.newPage();
  state.page = page;
  // Home Assistant asks an administrator to confirm a network setting that is new since the start
  // (frontend src/dialogs/http-pending-config, 20261125.7), over every page. A person answers it
  // once; here that is done when it stands in the way of a tap.
  await page.addLocatorHandler(
    page.locator('dialog-http-pending-config ha-button[slot="primaryAction"]'),
    (button) => button.click(),
  );
  page.on("pageerror", (error) => {
    const stack = String(error.stack ?? "");
    state.pageErrors.push({
      name: short(error.name, 60),
      message: short(error.message),
      ours: stack.includes(OUR_PATH),
    });
  });
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const url = message.location().url ?? "";
    state.consoleErrors.push({
      text: short(message.text()),
      url: short(url, 200),
      ours: url.includes(OUR_PATH) || message.text().includes(OUR_PATH),
    });
  });
  page.on("load", () => {
    state.loads += 1;
  });
  page.on("crash", () => {
    state.pageErrors.push({ name: "crash", message: "the page crashed", ours: false });
  });

  // Which script started a request: the browser's own devtools protocol knows, Playwright does not.
  const cdp = await state.context.newCDPSession(page);
  cdp.on("Network.requestWillBeSent", (event) => {
    if (isLocal(event.request.url) || !startedByBundle(event.initiator)) return;
    state.outsideFromBundle.push({ url: short(event.request.url, 200) });
  });
  await cdp.send("Network.enable");
  await cdp.send("Debugger.enable");
  await cdp.send("Debugger.setAsyncCallStackDepth", { maxDepth: 32 });

  await page.goto(args.panelPath ?? "/snugboard", { waitUntil: "domcontentloaded" });
  try {
    await page.locator("snugboard-panel").waitFor({ state: "attached", timeout: timeoutMs });
  } catch {
    let title = "?";
    try {
      title = await page.title();
    } catch {
      // the page may be gone
    }
    fail(
      `the panel element <snugboard-panel> did not appear within ${timeoutMs} ms. Expected the page /snugboard; ` +
        `the browser is at ${page.url()} (title "${short(title, 80)}"). ` +
        "On /auth/authorize the stored tokens were not accepted.",
    );
  }
  // A marker that only this page load has: a reload would remove it.
  const marker = `live-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const handle = await page.locator("snugboard-panel").elementHandle({ timeout: timeoutMs });
  try {
    await page.evaluate(attachProbe, { element: handle, marker, create: true });
  } finally {
    await handle.dispose();
  }
  return { opened: true };
}

async function waitFreshness(args) {
  const value = need(args.value, "value");
  const timeoutMs = args.timeoutMs ?? 30000;
  // In short steps, and the panel is looked up again before each: Home Assistant may take the
  // element away and make a new one while this waits (see the restart test).
  const deadline = Date.now() + timeoutMs;
  let reached = false;
  while (!reached) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    await ensurePanel(Math.min(left, 10000));
    try {
      await state.page.waitForFunction(
        (wanted) => window.__snugboardLiveTest.current === wanted,
        value,
        { timeout: Math.max(1, Math.min(deadline - Date.now(), 1000)), polling: 100 },
      );
      reached = true;
    } catch (error) {
      if (error?.name !== "TimeoutError") throw error;
    }
  }
  if (!reached) {
    const seen = await state.page
      .evaluate(() => ({
        current: window.__snugboardLiveTest.current,
        log: window.__snugboardLiveTest.log.map((entry) => entry.value),
      }))
      .catch(() => ({ current: "unknown (the page did not answer)", log: [] }));
    fail(
      `expected data-freshness="${value}" within ${timeoutMs} ms; it is "${seen.current}", ` +
        `after the sequence ${JSON.stringify(seen.log)}`,
    );
  }
  return { freshness: value };
}

/**
 * Reads the source of the panel that is on the page now. After a restart Home Assistant can take the
 * element away between looking it up and reading it: the old one has no source any more. So it is looked
 * up again, for at most `timeoutMs`. A panel that stays without a source still fails.
 */
async function readPanel(read, args, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    // Looking it up always gets a second: at the end of the time it is still the source that is missing.
    await ensurePanel(Math.max(1000, deadline - Date.now()));
    try {
      return await state.page.evaluate(read, args);
    } catch (error) {
      if (!String(error?.message).includes("the panel has no source") || Date.now() >= deadline)
        throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function snapshot(args) {
  return readPanel(
    summarize,
    { ids: args.entityIds ?? [] },
    Math.min(args.timeoutMs ?? 10000, 10000),
  );
}

async function waitState(args) {
  const id = need(args.entityId, "entityId");
  const value = need(args.value, "value");
  const timeoutMs = args.timeoutMs ?? 15000;
  // waitForFunction does not wait for a promise, so this polls by itself, with a deadline.
  const deadline = Date.now() + timeoutMs;
  let reached = false;
  try {
    for (;;) {
      const left = Math.max(1, deadline - Date.now());
      reached = await readPanel(entityHasState, { id, value }, Math.min(left, 10000));
      if (reached || Date.now() >= deadline) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!reached) fail("timeout");
  } catch (error) {
    if (error?.message !== "timeout") throw error;
    const last = await state.page
      .evaluate(summarize, { ids: [id] })
      .catch((problem) => ({ error: short(problem.message, 120) }));
    const seen = last.error
      ? `no snapshot (${last.error})`
      : `${id} is ${JSON.stringify(last.entities[id]?.state ?? null)}, freshness ${last.freshness}`;
    fail(`expected ${id} to be "${value}" within ${timeoutMs} ms in the panel's snapshot; ${seen}`);
  }
  return { entityId: id, value };
}

async function call(args) {
  await ensurePanel(10000);
  const action = {
    entityId: need(args.entityId, "entityId"),
    service: need(args.service, "service"),
    ...(args.data === undefined ? {} : { data: args.data }),
  };
  return state.page.evaluate(callSource, { action, confirm: args.confirm === true });
}

async function history(args) {
  await ensurePanel(10000);
  return state.page.evaluate(historySource, {
    entityId: need(args.entityId, "entityId"),
    windowMs: args.windowMs ?? 3600000,
    shape: args.shape ?? "spans",
    buckets: args.buckets,
  });
}

const panelPart = (selector) => state.page.locator(`snugboard-panel ${selector}`);

/** What the page shows now: the address, the title and how many cards are drawn. */
async function shown() {
  return {
    path: parse(state.page.url())?.pathname ?? null,
    title: (await panelPart(".page-title").innerText()).trim(),
    cards: await panelPart("snugboard-card").count(),
    failures: await panelPart(".load-failure").count(),
  };
}

/** Opens a page with its button in the navigation. */
async function showPage(args) {
  await ensurePanel(10000);
  const page = need(args.page, "page");
  if (!/^[a-z]+$/.test(page)) fail("page must be a word");
  const button = panelPart(`.nav-item[data-page="${page}"]`);
  await button.click({ timeout: 10000 });
  await panelPart(`.nav-item[data-page="${page}"][aria-current="page"]`).waitFor({ timeout: 10000 });
  // The invented house has locks but no lamp, climate or room, so only security has cards.
  const first = {
    lamps: "snugboard-kind-page",
    climate: "snugboard-kind-page",
    security: "snugboard-security-page snugboard-card",
  };
  if (Object.hasOwn(first, page)) {
    await panelPart(first[page]).first().waitFor({ state: "attached", timeout: 15000 });
  }
  return shown();
}

/** The back button of the browser. The page is not loaded again, so the marker stays. */
async function goBack(args) {
  const path = need(args.path, "path");
  await state.page.evaluate(() => window.history.back());
  await state.page.waitForURL((url) => url.pathname === path, { timeout: 10000 });
  return shown();
}

/** Uses the button of a lock card on the page that is open, and confirms with a code. */
async function tapLock(args) {
  const id = need(args.entityId, "entityId");
  if (!/^lock\.[a-z0-9_]+$/.test(id)) fail("entityId must be a lock");
  const code = need(args.code, "code");
  const card = panelPart(`snugboard-lock-card[item-id="${id}"]`);
  await card.getByRole("button", { name: need(args.button, "button"), exact: true }).click();
  const dialog = panelPart("snugboard-deliberate-dialog dialog");
  await dialog.locator("snugboard-code-field input").fill(code);
  // The button is `aria-disabled` for a moment after the dialog opens. The click waits for it.
  await dialog.locator(".confirm").click({ timeout: 10000 });
  await dialog.waitFor({ state: "detached", timeout: 10000 });
  return { confirmed: true };
}

async function report() {
  if (!state.page) fail("open the page first");
  const probe = await state.page
    .evaluate(() => {
      const T = window.__snugboardLiveTest;
      return T
        ? { marker: T.marker, replaced: T.replaced, log: T.log.map((entry) => [entry.at, entry.value]) }
        : null;
    })
    .catch(() => null);
  return {
    url: state.page.url(),
    markerFound: probe !== null,
    marker: probe?.marker ?? null,
    replaced: probe?.replaced ?? null,
    freshnessLog: (probe?.log ?? []).map(([at, value]) => ({
      afterMs: at - state.openedAt,
      value,
    })),
    loads: state.loads,
    pageErrors: state.pageErrors,
    consoleErrors: state.consoleErrors,
    outside: state.outside,
    outsideFromBundle: state.outsideFromBundle,
  };
}

async function close() {
  const browser = state.browser;
  state.browser = null;
  if (browser) await browser.close();
  return { closed: true };
}

const commands = {
  open,
  waitFreshness,
  snapshot,
  waitState,
  call,
  history,
  showPage,
  goBack,
  tapLock,
  report,
  close,
};

async function check() {
  const browser = await chromium.launch({ headless: true });
  await browser.close();
  process.stdout.write('{"ok":true}\n');
}

if (process.argv[2] === "--check") {
  check().catch((error) => {
    process.stderr.write(`${short(error.message, 400)}\n`);
    process.exit(1);
  });
} else {
  process.on("uncaughtException", (error) => {
    process.stderr.write(`${short(error.stack ?? error)}\n`);
    process.exit(2);
  });
  let chain = Promise.resolve();
  let closing = false;
  const lines = createInterface({ input: process.stdin });
  lines.on("line", (line) => {
    chain = chain.then(async () => {
      if (closing || line.trim() === "") return;
      let request;
      try {
        request = JSON.parse(line);
      } catch {
        reply({ id: null, ok: false, error: "the request is not JSON" });
        return;
      }
      const handler = Object.hasOwn(commands, request.cmd) ? commands[request.cmd] : undefined;
      if (!handler) {
        reply({ id: request.id ?? null, ok: false, error: `unknown command ${short(request.cmd, 40)}` });
        return;
      }
      try {
        const result = await handler(request);
        reply({ id: request.id ?? null, ok: true, result });
        if (request.cmd === "close") {
          closing = true;
          process.exit(0);
        }
      } catch (error) {
        reply({ id: request.id ?? null, ok: false, error: short(error?.message ?? error, 800) });
      }
    });
  });
  // Pytest went away without a close: do not leave a browser behind.
  lines.on("close", () => {
    chain.then(() => close().finally(() => process.exit(0)));
  });
}
