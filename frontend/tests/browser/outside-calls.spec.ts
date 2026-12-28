// Self-test of the outside-call guard in fixtures.ts. Fixture pages use reserved hostnames only
// (*.invalid, *.example); the guard aborts them, so nothing leaves the machine.
import type { Page } from "@playwright/test";
import { allowOutsideRequests, expect, test } from "./fixtures.ts";

async function servePage(page: Page, baseURL: string | undefined, name: string, body: string) {
  await page.route(`${baseURL}/__fixture/${name}.html`, (route) =>
    route.fulfill({ contentType: "text/html", body }),
  );
  await page.goto(`/__fixture/${name}.html`);
}

test("outside script, stylesheet, image and fetch are recorded and blocked", async ({
  page,
  baseURL,
  outsideRequests,
}) => {
  allowOutsideRequests();
  const reached: string[] = [];
  const failures: string[] = [];
  const origin = new URL(baseURL ?? "").origin;
  page.on("response", (response) => {
    if (new URL(response.url()).origin !== origin) reached.push(response.url());
  });
  page.on("requestfailed", (request) => {
    failures.push(`${request.failure()?.errorText ?? "unknown"} ${request.url()}`);
  });

  await servePage(
    page,
    baseURL,
    "outside-resources",
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Outside resources</title>
    <link rel="stylesheet" href="https://cdn.invalid.example/style.css" />
  </head>
  <body>
    <img src="https://img.invalid.example/pixel.png" alt="" />
    <script src="https://cdn.invalid.example/x.js"></script>
    <script>fetch("https://api.invalid.example/ping").catch(() => {});</script>
  </body>
</html>`,
  );
  await expect.poll(() => outsideRequests.length).toBe(4);

  expect(outsideRequests).toEqual(
    expect.arrayContaining([
      { url: "https://cdn.invalid.example/style.css", type: "stylesheet" },
      { url: "https://img.invalid.example/pixel.png", type: "image" },
      { url: "https://cdn.invalid.example/x.js", type: "script" },
      { url: "https://api.invalid.example/ping", type: "fetch" },
    ]),
  );
  await expect.poll(() => failures.length).toBe(4);
  expect(reached).toEqual([]);
  for (const failure of failures) {
    expect(failure).toContain("net::ERR_BLOCKED_BY_CLIENT");
  }
});

test("an outside WebSocket is recorded", async ({ page, baseURL, outsideRequests }) => {
  allowOutsideRequests();
  await servePage(
    page,
    baseURL,
    "outside-websocket",
    `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Outside WebSocket</title></head>
  <body>
    <script>new WebSocket("wss://ws.invalid.example/");</script>
  </body>
</html>`,
  );
  await expect.poll(() => outsideRequests.length).toBe(1);
  expect(outsideRequests).toEqual([{ url: "wss://ws.invalid.example/", type: "websocket" }]);
});

test("same-origin resources and a data: image record nothing", async ({
  page,
  baseURL,
  outsideRequests,
}) => {
  await servePage(
    page,
    baseURL,
    "local-only",
    `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Local only</title></head>
  <body>
    <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="" />
    <script type="module" src="/snugboard-panel.js"></script>
  </body>
</html>`,
  );
  await page.waitForLoadState("load");
  expect(outsideRequests).toEqual([]);
});

test("the real panel page records nothing", async ({ page, outsideRequests }) => {
  await page.goto("/");
  await expect(page.locator("snugboard-panel h1")).toHaveText("Snugboard");
  expect(outsideRequests).toEqual([]);
});

test("a page with a policy that blocks outside requests is still caught", async ({
  page,
  baseURL,
  outsideRequests,
}) => {
  allowOutsideRequests();
  await page.route(`${baseURL}/__fixture/with-policy.html`, (route) =>
    route.fulfill({
      contentType: "text/html",
      headers: {
        "content-security-policy":
          "default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self'",
      },
      body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Policy</title></head>
<body><img src="https://img.invalid.example/pixel.png" alt="">
<iframe srcdoc="<img src='https://frame.invalid.example/p.png'>"></iframe>
<script src="/__fixture/local.js"></script></body></html>`,
    }),
  );
  await page.route(`${baseURL}/__fixture/local.js`, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: 'fetch("https://api.invalid.example/ping").catch(() => {});',
    }),
  );
  await page.goto("/__fixture/with-policy.html");
  await expect
    .poll(() => outsideRequests.map((request) => request.url).sort())
    .toEqual(
      expect.arrayContaining([
        "https://api.invalid.example/ping",
        "https://img.invalid.example/pixel.png",
      ]),
    );
  expect(outsideRequests.every((request) => request.type.startsWith("blocked by policy"))).toBe(
    true,
  );
});
