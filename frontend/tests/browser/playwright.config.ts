import { defineConfig } from "@playwright/test";
import { BROWSER_RE } from "../../../scripts/test-layout.mjs";

// Phone, tablet and desktop. One browser (Chromium) on branches; more later (0.4.2).
const port = Number(process.env.PORT ?? 4173);
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: ".",
  // Same definition as the guard. Playwright matches against the absolute path.
  testMatch: new RegExp(BROWSER_RE.source.replace(/^\^/, "/")),
  timeout: 30_000,
  retries: 0,
  reporter: [["list"]],
  // A service worker can answer requests without context.route seeing them. Playwright
  // recommends "block" when requests are intercepted.
  use: { baseURL: origin, serviceWorkers: "block" },
  webServer: {
    command: "node scripts/serve.mjs",
    cwd: "../../..",
    url: `${origin}/`,
    reuseExistingServer: false,
    timeout: 15_000,
  },
  projects: [
    { name: "phone", use: { browserName: "chromium", viewport: { width: 390, height: 844 } } },
    { name: "tablet", use: { browserName: "chromium", viewport: { width: 820, height: 1180 } } },
    { name: "desktop", use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
  ],
});
