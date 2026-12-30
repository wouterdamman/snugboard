// The words that are not in the first load come in a file per language (contract 1.3, section 10):
// a page asks for its own language only, shows nothing of another one, and says so when it fails.
import type { Page, Route } from "@playwright/test";
import { expect, test } from "../fixtures.ts";

const ANY = /\/chunk-[A-Z0-9]{8}\.js$/;
/** A text that is in one file of the build only. */
const MARK = {
  en: "There are no lamps in this home yet.",
  nl: "Er zijn nog geen lampen in dit huis.",
  enEdit: "You are changing your own dashboard.",
  nlEdit: "Je past je eigen dashboard aan.",
};

/** Which of the word files the page asked for. */
async function watch(page: Page): Promise<string[]> {
  const seen: string[] = [];
  await page.route(ANY, async (route) => {
    const answer = await route.fetch();
    const text = await answer.text();
    for (const [name, mark] of Object.entries(MARK)) if (text.includes(mark)) seen.push(name);
    await route.fulfill({ response: answer, body: text });
  });
  return seen;
}

async function onlyFile(page: Page, mark: string, act: (route: Route) => Promise<void>) {
  await page.route(ANY, async (route) => {
    const answer = await route.fetch();
    const text = await answer.text();
    return text.includes(mark) ? act(route) : route.fulfill({ response: answer, body: text });
  });
}

const cards = (page: Page) => page.locator("snugboard-kind-page snugboard-lamp-card");
const failure = (page: Page) => page.locator(".load-failure");
const shell = (page: Page) => page.locator("snugboard-demo-root");

for (const lang of ["en", "nl"] as const) {
  test(`${lang}: a page and the edit mode ask for the words of that language only`, async ({
    page,
  }) => {
    const seen = await watch(page);
    await page.goto(`/demo.html?house=default&lang=${lang}&page=lamps`);
    await expect(cards(page).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(seen).toEqual([lang]);
    await page.goto(`/demo.html?house=default&lang=${lang}&edit=try`);
    await page
      .getByRole("button", {
        name: lang === "en" ? "Change my dashboard" : "Mijn dashboard aanpassen",
      })
      .click();
    await expect(page.locator("snugboard-edit-bar")).toContainText(MARK[`${lang}Edit`]);
    expect(seen.filter((name) => name.endsWith("Edit"))).toEqual([`${lang}Edit`]);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  });
}

test("the words take long: the home does not wait, and a page says that it is loading in its own language", async ({
  page,
}) => {
  let bring = () => undefined as void;
  const held = new Promise<void>((resolve) => {
    bring = resolve;
  });
  await onlyFile(page, MARK.nl, async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto("/demo.html?house=default&lang=nl");
  await expect(page.locator("snugboard-room-tile .main").first()).toBeVisible();
  await page.locator('.nav-item[data-page="lamps"]').click();
  await expect(shell(page)).toContainText("Laden");
  await expect(cards(page)).toHaveCount(0);
  await expect(shell(page)).not.toContainText(/undefined|Loading|null/);
  bring();
  await expect(cards(page).first()).toBeVisible();
  await expect(shell(page)).toContainText(/van \d+ aan/);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("the words do not arrive: the page says so in its own language and can bring them", async ({
  page,
}) => {
  let gone = true;
  await onlyFile(page, MARK.nl, (route) =>
    gone ? route.fulfill({ status: 404, body: "not found" }) : route.fallback(),
  );
  await page.goto("/demo.html?house=default&lang=nl");
  // The home needs none of them.
  await expect(page.locator("snugboard-room-tile .main").first()).toBeVisible();
  await expect(failure(page)).toHaveCount(0);
  await page.locator('.nav-item[data-page="lamps"]').click();
  await expect(failure(page)).toHaveCount(1);
  await expect(failure(page)).toContainText("kon niet worden geladen");
  await expect(cards(page)).toHaveCount(0);
  gone = false;
  await page.getByRole("button", { name: "Opnieuw proberen" }).click();
  await expect(cards(page).first()).toBeVisible();
  await expect(failure(page)).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("a damaged file of words is not used: only a reload is offered", async ({ page }) => {
  await onlyFile(page, MARK.en, (route) =>
    route.fulfill({ contentType: "text/javascript", body: "export const WORDS = 5;" }),
  );
  await page.goto("/demo.html?house=default&page=lamps");
  await expect(failure(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

test("another language while a page is open: the whole page is in the new one", async ({
  page,
}) => {
  await page.goto("/demo.html?house=default&lang=en&page=lamps");
  await expect(cards(page).first()).toBeVisible();
  const say = (lang: string) =>
    shell(page).evaluate((root, to) => {
      const shell = root as unknown as { params: object };
      shell.params = { ...shell.params, lang: to };
    }, lang);
  await say("nl");
  await expect(cards(page).first()).toBeVisible();
  await expect(shell(page)).toContainText(/van \d+ aan/);
  await expect(page.locator("snugboard-kind-page")).not.toContainText(/ of \d+ on/);
  await say("en");
  await expect(shell(page)).toContainText(/ of \d+ on/);
  await expect(cards(page).first()).toBeVisible();
});
