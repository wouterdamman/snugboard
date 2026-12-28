// One browser scenario for proof 0.1.2. Opens a URL in a fresh headless Chrome
// context (channel "chrome"), optionally seeds localStorage and a simulated
// companion-app bridge before any page script runs, waits, then reads state.
//
// Input (one JSON argument):
//   { url, tokens, localStorage: {key: rawString}, externalStub: {token} | null,
//     viewport: {width, height}, settleMs, screenshot, navigateAfter, screenshotAfter }
//   tokens: JSON string stored in localStorage "hassTokens" (only if not set yet).
//   localStorage values are raw strings written as-is (JSON-encoded by the caller).
//   externalStub: simulates the companion app interface, see externalInit.
//   Every call is a fresh browser context: nothing is kept between runs.
// Output (one JSON line on stdout): see the probe object below.

import { chromium } from "playwright-core";

const args = JSON.parse(process.argv[2]);

// Simulated companion app bridge. Runs before any page script. It answers
// config/get on the "externalBus" channel and returns the token for
// getExternalAuth, the same way the iOS/Android app would. It is NOT the real app.
const externalInit = (cfg) => {
  window.__extLog = [];
  const reply = (msg) => setTimeout(() => window.externalBus && window.externalBus(msg), 0);
  const handle = (raw) => {
    const msg = typeof raw === "string" ? JSON.parse(raw) : raw;
    window.__extLog.push(msg.type || "?");
    if (msg.type === "config/get") {
      reply({
        id: msg.id,
        type: "result",
        success: true,
        result: {
          hasSettingsScreen: false,
          hasSidebar: true,
          canWriteTag: false,
          hasBarCode: false,
          hasExoPlayer: false,
          canExoPlayer: false,
          appVersion: "simulated",
          safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
        },
      });
    } else if (msg.id !== undefined) {
      reply({ id: msg.id, type: "result", success: true, result: null });
    }
  };
  window.externalApp = {
    externalBus: (raw) => handle(raw),
    getExternalAuth: (raw) => {
      const payload = JSON.parse(raw);
      window.__extLog.push("getExternalAuth");
      // The frontend callback is (ok, result): ok truthy resolves, falsy rejects.
      setTimeout(() => window[payload.callback](true, { access_token: cfg.token, expires_in: 1800 }), 0);
    },
  };
};

const browser = await chromium.launch({ channel: "chrome", headless: true });
const out = { pageErrors: [], consoleErrors: [] };
try {
  const context = await browser.newContext({
    viewport: args.viewport || { width: 1280, height: 800 },
  });
  for (const [key, value] of Object.entries(args.localStorage || {})) {
    await context.addInitScript(([k, v]) => {
      if (!window.sessionStorage.getItem("seeded:" + k)) {
        window.localStorage.setItem(k, v);
        window.sessionStorage.setItem("seeded:" + k, "1");
      }
    }, [key, value]);
  }
  if (args.tokens) {
    await context.addInitScript((tokens) => {
      if (!window.localStorage.getItem("hassTokens")) {
        window.localStorage.setItem("hassTokens", tokens);
      }
    }, args.tokens);
  }
  if (args.externalStub) {
    await context.addInitScript(`(${externalInit.toString()})(${JSON.stringify(args.externalStub)});`);
  }
  const page = await context.newPage();
  out.badResponses = [];
  page.on("response", (res) => {
    if (res.status() >= 400) out.badResponses.push(`${res.status()} ${res.url().replace(/^https?:\/\/[^/]+/, "")}`);
  });
  page.on("pageerror", (err) =>
    out.pageErrors.push(String((err && (err.stack || err.message)) || JSON.stringify(err)).slice(0, 300))
  );
  page.on("console", (msg) => {
    if (msg.type() === "error") out.consoleErrors.push(msg.text().slice(0, 200));
  });

  await page.goto(args.url, { waitUntil: "load", timeout: 120000 });
  await page.waitForTimeout(args.settleMs ?? 8000);

  const probe = await page.evaluate(() => {
    // Depth-first search that also enters open shadow roots.
    const walk = (root, test, acc = []) => {
      for (const el of root.querySelectorAll("*")) {
        if (test(el)) acc.push(el);
        if (el.shadowRoot) walk(el.shadowRoot, test, acc);
      }
      return acc;
    };
    const ha = document.querySelector("home-assistant");
    const hass = ha && ha.hass;
    const panel = walk(document, (el) => el.tagName.toLowerCase() === "snugboard-panel")[0];
    const sidebar = walk(document, (el) => el.tagName.toLowerCase() === "ha-sidebar")[0];
    const sidebarLabels = walk(
      document,
      (el) =>
        /sidebar/i.test(el.getAttribute("label") || "") ||
        /sidebar/i.test(el.getAttribute("aria-label") || "")
    ).map((el) => el.getAttribute("label") || el.getAttribute("aria-label"));
    const wrapper = panel && panel.parentElement;
    return {
      finalUrl: location.href,
      hass: hass
        ? {
            userData: hass.userData ?? null,
            systemData: hass.systemData ?? null,
            dockedSidebar: hass.dockedSidebar ?? null,
            kioskMode: hass.kioskMode ?? null,
            externalHasSidebar: hass.auth && hass.auth.external ? hass.auth.external.config.hasSidebar : null,
            externalAuth: Boolean(hass.auth && hass.auth.external),
          }
        : null,
      localStorage: {
        dockedSidebar: localStorage.getItem("dockedSidebar"),
        defaultPanel: localStorage.getItem("defaultPanel"),
      },
      sidebar: {
        present: Boolean(sidebar),
        width: sidebar ? Math.round(sidebar.getBoundingClientRect().width) : 0,
        menuLabels: sidebarLabels.slice(0, 6),
      },
      panel: panel
        ? {
            found: true,
            text: panel.shadowRoot.textContent.replace(/\s+/g, " ").trim(),
            narrow: panel._narrow ?? null,
            route: panel._route ?? null,
            panel: panel._panel ? { component_name: panel._panel.component_name, url_path: panel._panel.url_path } : null,
            wrapperTag: wrapper ? wrapper.tagName.toLowerCase() : null,
            wrapperPaddingTop: wrapper ? wrapper.style.paddingTop : null,
          }
        : { found: false },
      panels: hass && hass.panels ? Object.keys(hass.panels).sort() : null,
      externalLog: window.__extLog || null,
    };
  });
  Object.assign(out, probe);
  if (args.dispatchToggle) {
    // What the panel gets when it asks Home Assistant to open the menu.
    await page.evaluate(() => {
      const find = (root) => {
        for (const el of root.querySelectorAll("*")) {
          if (el.tagName.toLowerCase() === "snugboard-panel") return el;
          if (el.shadowRoot) { const hit = find(el.shadowRoot); if (hit) return hit; }
        }
        return null;
      };
      const el = find(document);
      if (el) el.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
    });
    await page.waitForTimeout(2000);
    out.afterToggle = await page.evaluate(() => {
      const walk = (root, acc = []) => {
        for (const el of root.querySelectorAll("*")) {
          if (el.tagName.toLowerCase() === "ha-sidebar") acc.push(el);
          if (el.shadowRoot) walk(el.shadowRoot, acc);
        }
        return acc;
      };
      const sb = walk(document)[0];
      return { sidebarWidth: sb ? Math.round(sb.getBoundingClientRect().width) : 0 };
    });
  }
  if (args.screenshot) {
    await page.screenshot({ path: args.screenshot, fullPage: false });
  }
  // Optional in-app navigation (no reload): used to check that the kiosk flag resets.
  if (args.navigateAfter) {
    await page.evaluate((path) => {
      history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate", { state: null }));
    }, args.navigateAfter);
    await page.waitForTimeout(3000);
    out.afterNavigate = await page.evaluate(() => {
      const ha = document.querySelector("home-assistant");
      return { url: location.href, kioskMode: ha && ha.hass ? ha.hass.kioskMode : null };
    });
    if (args.screenshotAfter) {
      await page.screenshot({ path: args.screenshotAfter, fullPage: false });
    }
  }
} catch (err) {
  out.error = String(err.message || err).slice(0, 400);
} finally {
  await browser.close();
}
console.log(JSON.stringify(out));
