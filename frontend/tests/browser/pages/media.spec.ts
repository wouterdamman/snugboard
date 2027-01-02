// The Media page (docs/contracts/3.3c-media.md) in the demo: invented speakers, one of each situation.
import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";
import { doubleText } from "../double-text.ts";
import { expect, test } from "../fixtures.ts";
import { listen, sent, sentTo, report as tell } from "./house.ts";

const SETTINGS = "/demo.html?house=default&settings=media";
const MEDIA = `${SETTINGS}&page=media`;
const cardOf = (page: Page, key: string) =>
  page.locator(`snugboard-media-page snugboard-speaker-card[item-id="media_player.demo_s_${key}"]`);
const row = (card: Locator, key: string) => card.locator(`[data-id="media_player.demo_s_${key}"]`);
const whole = (card: Locator) => card.getByRole("slider", { name: "Whole group" });
const level = (card: Locator, name: string) =>
  card.getByRole("slider", { name: `Volume of ${name}` });
const axe = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations.map(({ id }) => id)).toEqual([]);

for (const [width, theme, lang] of [
  [320, "pastel", "nl"],
  [390, "black", "nl"],
  [820, "pastel", "en"],
  [1280, "black", "en"],
] as const)
  for (const size of [100, 200])
    test(`Media at ${width} px, ${theme}, ${size} % text`, async ({ page }, info) => {
      test.skip(info.project.name !== "phone", "sets its own width");
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${MEDIA}&theme=${theme}&lang=${lang}`);
      await expect(row(cardOf(page, "big"), "small")).toBeVisible();
      if (size === 200) await doubleText(page, "snugboard-demo-root");
      await cardOf(page, "bath")
        .getByRole("button", { name: /^Speakers/ })
        .click();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
      const small = await page
        .locator("snugboard-media-page button, snugboard-media-page [role=slider]")
        .evaluateAll((all) =>
          all
            .map((one) => one.getBoundingClientRect())
            .filter(({ width: wide, height }) => wide < 43.9 || height < 43.9),
        );
      expect(small).toEqual([]);
      // Nothing is wider than its card.
      expect(
        await page.locator("snugboard-speaker-card").evaluateAll((all) =>
          all.some((card) => {
            const edge = card.getBoundingClientRect().right + 0.5;
            return Array.from(card.shadowRoot?.querySelectorAll("button, .name, .soft") ?? []).some(
              (one) => one.getBoundingClientRect().right > edge,
            );
          }),
        ),
      ).toBe(false);
      await axe(page);
    });

test("the cover is a square, and each screen shows what it can", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "sets its own size");
  const open = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await page.goto("/demo.html?house=family&settings=modules&page=media&lang=nl");
    await expect(page.getByRole("button", { name: "Alles pauzeren" })).toBeVisible();
    await expect(page.locator("snugboard-speaker-card .cover").first()).toBeVisible();
  };
  const boxes = (selector: string) =>
    page.locator(selector).evaluateAll((all) =>
      all.map((one) => {
        const { left, right, top, bottom, width, height } = one.getBoundingClientRect();
        return { left, right, top, bottom, width, height };
      }),
    );
  for (const [width, height] of [
    [390, 844],
    [820, 1180],
    [1280, 800],
    [1920, 1080],
  ] as const) {
    await open(width, height);
    const covers = await boxes("snugboard-speaker-card .cover");
    for (const cover of covers) expect(Math.abs(cover.width - cover.height)).toBeLessThan(1);
    // The song and the buttons stand beside it, and never over it.
    const [cover] = covers;
    for (const other of await boxes("snugboard-speaker-card[large] :is(.lines, .pill, .buttons)"))
      expect(other.left).toBeGreaterThan(cover?.right ?? Number.POSITIVE_INFINITY);
    const cards = await boxes("snugboard-speaker-card");
    expect(cards).toHaveLength(2);
    // Small beside the large one. Not in px: with wide letters its buttons go under the name on a phone.
    expect(cards[1]?.height).toBeLessThan((cards[0]?.height ?? 0) / 2);
    // The small one under the group, and beside it on a large screen.
    expect((cards[1]?.top ?? 0) < (cards[0]?.bottom ?? 0)).toBe(width === 1920);
  }
  // A group of two, another speaker and the buttons, without scrolling. Also with the wider letters of another
  // device, and with the height that the bar of an Android tablet leaves.
  for (const height of [800, 752])
    for (const font of [null, "Verdana, sans-serif"]) {
      await open(1280, height);
      if (font !== null) {
        const root = page.locator("snugboard-demo-root");
        await root.evaluate(
          (element, family) =>
            (element as HTMLElement).style.setProperty("--sb-font-family", family),
          font,
        );
        await expect(page.locator("snugboard-speaker-card .name").first()).toHaveCSS(
          "font-family",
          font,
        );
      }
      const [bar] = await boxes(".nav-item");
      const [demo] = await boxes(".bar");
      const buttons = await boxes("snugboard-media-page .buttons .btn");
      const last = Math.max(...buttons.map(({ bottom }) => bottom));
      expect(last - (demo?.height ?? 0)).toBeLessThan(bar?.top ?? 0);
    }
});

test("the volume of one speaker follows the finger, under its name", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "with a mouse");
  await page.goto(`${MEDIA}&lang=en`);
  const bath = cardOf(page, "bath");
  await expect(bath.locator(".who").first()).toContainText("Volume 30%");
  await level(bath, "Bathroom").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 200));
  const box = await level(bath, "Bathroom").boundingBox();
  if (box === null) throw new Error("no slider");
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 4 });
  await expect(bath.locator(".who").first()).toContainText("will be");
  await page.mouse.up();
  await expect(bath.locator(".who").first()).not.toContainText("will be");
  await expect(bath.locator(".who").first()).not.toContainText("30%");
});

test("every situation is said in words", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const big = cardOf(page, "big");
  await expect(row(big, "big")).toContainText("Starts the group");
  await expect(row(big, "big").getByRole("switch")).toHaveCount(0);
  await expect(row(big, "small")).toContainText("Plays along");
  await expect(row(big, "bath")).toContainText("Does not play along");
  await expect(row(big, "up")).toContainText("Plays with");
  await expect(row(big, "gone")).toContainText("Not reporting");
  await expect(row(big, "gone").locator("button, [role=slider]")).toHaveCount(0);
  await expect(row(big, "alone")).toHaveCount(0);
  const up = cardOf(page, "up");
  await expect(row(up, "quiet")).toContainText("Does not report a volume");
  await expect(row(up, "up")).toContainText("Muted");
  await expect(up).toContainText("And 1 more speaker that is not on this page");
  // One of them can be moved: then there is no slider for the group.
  await expect(whole(up)).toHaveCount(0);
  await expect(cardOf(page, "alone")).toContainText("Cannot play along with others");
  // A name of the house is text.
  await expect(cardOf(page, "alone")).toContainText("<b>A speaker that plays alone</b>");
});

test("the slider of the group moves everybody, and keeps the difference", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const big = cardOf(page, "big");
  await expect(whole(big)).toHaveValue("40");
  await whole(big).press("End");
  await expect(level(big, "Living room")).toHaveValue("100");
  await expect(level(big, "Kitchen")).toHaveValue("100");
  // Back within one movement: the difference of 40 is there again.
  await whole(big).press("PageDown");
  const now = async (name: string) => Number(await level(big, name).inputValue());
  await expect.poll(async () => (await now("Kitchen")) < 100).toBe(true);
  for (let at = 0; at < 90; at += 1) await whole(big).press("ArrowLeft");
  await expect(whole(big)).toHaveValue("0");
  await expect.poll(async () => (await now("Kitchen")) + (await now("Living room"))).toBe(0);
  await expect(whole(big)).toBeFocused();
  for (let at = 0; at < 40; at += 1) await whole(big).press("ArrowRight");
  await expect.poll(async () => [await now("Living room"), await now("Kitchen")]).toEqual([60, 20]);
});

test("while sliding the numbers say what they will be, and nothing is sent", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "with a mouse");
  await page.goto(`${MEDIA}&lang=en`);
  const big = cardOf(page, "big");
  const box = await whole(big).boundingBox();
  if (box === null) throw new Error("no slider");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.4, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, y, { steps: 5 });
  await expect(row(big, "small")).toContainText("will be");
  await expect(level(big, "Kitchen")).toHaveValue("20");
  await page.mouse.up();
  await expect(level(big, "Kitchen")).not.toHaveValue("20");
  await expect(row(big, "small")).not.toContainText("will be");
});

test("a speaker joins and leaves, and the focus stays on its switch", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const big = cardOf(page, "big");
  const bath = row(big, "bath").getByRole("switch", { name: "Bathroom plays along" });
  await bath.focus();
  await bath.press("Space");
  await expect(bath).toHaveAttribute("aria-checked", "true");
  await expect(bath).toBeFocused();
  await expect(big.locator("p.soft[role=status]")).toContainText("Bathroom");
  await expect(big.locator("p.soft[role=status]")).toContainText("plays along");
  await expect(cardOf(page, "bath")).toHaveCount(0);
  await expect(level(big, "Bathroom")).toHaveValue("30");
  await bath.press("Space");
  await expect(bath).toHaveAttribute("aria-checked", "false");
  await expect(bath).toBeFocused();
  await expect(cardOf(page, "bath")).toBeVisible();
});

test("a small card unfolds the speakers, and the group that is made has the focus", async ({
  page,
}) => {
  await page.goto(`${MEDIA}&lang=en`);
  const bath = cardOf(page, "bath");
  const more = bath.getByRole("button", { name: "Speakers: Bathroom" });
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(bath.getByRole("switch")).toHaveCount(0);
  await more.press("Enter");
  await expect(more).toHaveAttribute("aria-expanded", "true");
  const turn = row(bath, "small").getByRole("switch");
  await turn.press("Space");
  await expect(turn).toHaveAttribute("aria-checked", "true");
  await expect(turn).toBeFocused();
  await expect(bath).toHaveAttribute("large", "");
});

test("a speaker that asks first asks when it joins", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const turn = row(cardOf(page, "big"), "asks").getByRole("switch");
  await turn.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(turn).toHaveAttribute("aria-checked", "false");
  await expect(turn).toHaveAttribute("aria-busy", "false");
  await turn.click();
  await dialog.getByRole("button").last().click();
  await expect(turn).toHaveAttribute("aria-checked", "true");
  // The slider of the group leaves it alone, and says so.
  await expect(cardOf(page, "big")).toContainText("Without A speaker that asks first");
});

test("radio, a TV, the remote and pausing everything", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const at = page.locator("snugboard-media-page");
  const radio = at.getByRole("button", { name: "Radio", exact: true });
  await expect(radio).toHaveAttribute("aria-expanded", "false");
  await radio.click();
  // Only what somebody chose: not the line that is also a source.
  await expect(at.getByRole("group", { name: "Radio" }).getByRole("button")).toHaveText([
    "Radio North",
    "Radio <i>South</i>",
  ]);
  await at.getByRole("button", { name: "Radio North" }).click();
  await at.getByRole("button", { name: /^Turn off: Television/ }).click();
  await expect(at.getByRole("button", { name: /^Turn on: Television/ })).toBeVisible();
  await at.getByRole("button", { name: "Pause all" }).click();
  await expect(
    cardOf(page, "big").getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await expect(
    cardOf(page, "alone").getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await at.getByRole("button", { name: /^Remote/ }).click();
  await expect(page.locator("snugboard-remote-page")).toBeVisible();
});

test("without the module there is no page, no place in the bar and no file", async ({ page }) => {
  await page.goto("/demo.html?house=default&page=media&lang=en");
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(page.locator('.nav-item[data-page="media"]')).toHaveCount(0);
  expect(await page.evaluate(() => customElements.get("snugboard-media-page") === undefined)).toBe(
    true,
  );
});

test("old data: nothing can be pressed, and the page says why", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en&network=dropping`);
  const turn = row(cardOf(page, "big"), "bath").getByRole("switch");
  await expect(turn).toHaveAttribute("aria-disabled", "true", { timeout: 20_000 });
  // The form stays: what it does, the buttons and then the slider.
  const big = cardOf(page, "big");
  const tops = await Promise.all(
    [
      big.locator(".side > .pill"),
      big.getByRole("button", { name: "Previous" }),
      big.locator(".side > snugboard-slider"),
    ].map(async (one) => (await one.boundingBox())?.y ?? 0),
  );
  expect([...tops].sort((a, b) => a - b)).toEqual(tops);
  await axe(page);
});

test("the speaker on Home moves its whole group", async ({ page }) => {
  // High enough that nothing folds.
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 800, height: 2400 });
  await page.goto(`${SETTINGS}&lang=en`);
  const card = page.locator("snugboard-arrange snugboard-group-card");
  await expect(whole(card)).toHaveValue("40");
  await expect(card.getByRole("switch")).toHaveCount(0);
  // Every name is heard, and one line is seen.
  await expect(card.locator(".name").first()).toHaveText(/^Living room \+ 1 \+ Kitchen$/);
  await axe(page);
  // The Media page and its file are not needed for it.
  expect(await page.evaluate(() => customElements.get("snugboard-speaker-card"))).toBeUndefined();
});

/** What Home Assistant reports about who plays together, as if somebody changed it with another app. */
const report = (page: Page, groups: Readonly<Record<string, readonly string[]>>) =>
  page.locator("snugboard-demo-root").evaluate((root, to) => {
    type State = { attributes: ReadonlyMap<string, unknown> };
    type Home = { entities: ReadonlyMap<string, { state: State }> };
    const page = root as unknown as { home: Home };
    const entities = new Map(page.home.entities);
    const id = (key: string) => `media_player.demo_s_${key}`;
    for (const [key, members] of Object.entries(to)) {
      const entity = entities.get(id(key));
      if (entity === undefined) throw new Error(key);
      const attributes = new Map(entity.state.attributes).set("group_members", members.map(id));
      entities.set(id(key), { ...entity, state: { ...entity.state, attributes } });
    }
    page.home = { ...page.home, entities };
  }, groups);

test("a slider never becomes another one under a finger", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "with a mouse");
  await page.setViewportSize({ width: 1280, height: 1400 });
  await page.goto(`${SETTINGS}&lang=en`);
  const card = page.locator("snugboard-arrange snugboard-group-card");
  const own = card.getByRole("slider", { name: "Volume: Living room" });
  const slide = async (slider: Locator, to: number) => {
    const box = await slider.boundingBox();
    if (box === null) throw new Error("no slider");
    await page.mouse.move(box.x + box.width * 0.5, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * to, box.y + box.height / 2, { steps: 4 });
  };
  const volumes = () =>
    page.locator("snugboard-demo-root").evaluate((root) => {
      type Home = {
        entities: ReadonlyMap<string, { state: { attributes: Map<string, unknown> } }>;
      };
      const { entities } = (root as unknown as { home: Home }).home;
      return ["big", "small"].map((key) =>
        Math.round(
          Number(entities.get(`media_player.demo_s_${key}`)?.state.attributes.get("volume_level")) *
            100,
        ),
      );
    });
  await expect(whole(card)).toHaveValue("40");
  // The group ends while somebody slides: nobody gets a volume that was meant for the group.
  await slide(whole(card), 0.8);
  await report(page, { big: ["big"], small: ["small"] });
  await expect(own).toHaveCount(0);
  await page.mouse.up();
  await expect(own).toHaveValue("60");
  expect(await volumes()).toEqual([60, 20]);
  // A group begins while somebody slides: only the speaker itself changes.
  await slide(own, 0.3);
  await report(page, { big: ["big", "small"], small: ["big", "small"] });
  await expect(whole(card)).toHaveCount(0);
  await page.mouse.up();
  await expect(whole(card)).toBeVisible();
  const [big, small] = await volumes();
  expect(big).toBeLessThan(40);
  expect(small).toBe(20);
});

test("Extras: a source becomes a button under Radio", async ({ page }) => {
  await page.goto(`${SETTINGS}&lang=en`);
  await page.locator(".round.gear").click();
  await page.locator("snugboard-edit-look .modules").click();
  const extras = page.locator("snugboard-edit-modules");
  await extras.locator('[data-part="media"] .part').first().click();
  const lists = extras.locator("snugboard-pick-list");
  await expect(lists).toHaveCount(2);
  // A TV and a speaker can be on the page, a lamp can not.
  await expect(lists.first().getByText("Kitchen", { exact: true }).first()).toBeVisible();
  const source = lists.nth(1).getByRole("switch").first();
  await expect(source).toBeChecked();
  await source.click();
  await expect(source).not.toBeChecked();
  await axe(page);
});

/** Where the focus is: the name of the control, and the speaker of the card and of the row around it. */
const focusOf = (page: Page) =>
  page.evaluate(() => {
    let at = document.activeElement;
    let card = "";
    while (at?.shadowRoot?.activeElement) {
      card = at.getAttribute("item-id") ?? card;
      at = at.shadowRoot.activeElement;
    }
    const short = (id?: string | null) => id?.replace("media_player.demo_s_", "") ?? "";
    return {
      tag: at?.localName,
      name: at?.getAttribute("aria-label") ?? "",
      card: short(card),
      row: short(at?.closest<HTMLElement>("[data-id]")?.dataset.id),
    };
  });

test("the focus stays on the switch of the same speaker when its card gets another place", async ({
  page,
}) => {
  await page.goto(`${MEDIA}&lang=en`);
  await expect(whole(cardOf(page, "big"))).toBeVisible();
  // The one that leads stands after the one that leaves, with another card in between: then its card moves.
  const group = ["bath", "big"];
  await report(page, { big: group, small: ["small"], bath: group });
  const card = cardOf(page, "bath");
  const turn = row(card, "big").getByRole("switch", { name: "Living room plays along" });
  await turn.focus();
  await listen(card);
  await report(page, { big: ["big"], bath: ["bath"] });
  await expect(turn).toHaveAttribute("aria-checked", "false");
  await expect(cardOf(page, "big")).toBeVisible();
  const here = { tag: "button", name: "Living room plays along", card: "bath", row: "big" };
  await expect.poll(() => focusOf(page)).toEqual(here);
  await page.keyboard.press("Space");
  await expect
    .poll(() => sent(page))
    .toEqual(['join {"group_members":["media_player.demo_s_big"]}']);
  expect(await sentTo(page)).toEqual(["media_player.demo_s_bath"]);
});

test("a switch that goes leaves the focus on something that does nothing", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const big = cardOf(page, "big");
  await row(big, "small").getByRole("switch").focus();
  await listen(big);
  // Now that speaker leads, and the one that led is a member.
  await report(page, { big: ["small", "big"], small: ["small", "big"] });
  const small = cardOf(page, "small");
  await expect(row(small, "big").getByRole("switch")).toBeVisible();
  await expect
    .poll(() => focusOf(page))
    .toEqual({ tag: "div", name: "", card: "small", row: "small" });
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  // And when it does not report any more.
  await row(small, "big").getByRole("switch").focus();
  await tell(page, "media_player.demo_s_big", { value: "unavailable" });
  await expect.poll(async () => (await focusOf(page)).tag).toBe("div");
  await page.keyboard.press("Space");
  await page.waitForTimeout(500);
  expect(await sent(page)).toEqual([]);
});

test("the button of a speaker that joins does not become its switch", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const more = cardOf(page, "bath").getByRole("button", { name: "Speakers: Bathroom" });
  await more.focus();
  const group = ["big", "small", "bath"];
  await report(page, { big: group, small: group, bath: group });
  await expect(cardOf(page, "bath")).toHaveCount(0);
  await expect
    .poll(() => focusOf(page))
    .toEqual({ tag: "div", name: "", card: "big", row: "bath" });
});

test("after Pause all the page says what was asked, and keeps the focus", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const at = page.locator("snugboard-media-page");
  // One that asks first plays too: it is left alone.
  await tell(page, "media_player.demo_s_asks", { value: "playing" });
  await listen(cardOf(page, "big"));
  const all = at.getByRole("button", { name: "Pause all" });
  await all.press("Enter");
  await expect(at.locator(".foot > [role=status]")).toHaveText(
    /^Asked to pause: Living room, .*\. Not paused, because it asks first: A speaker that asks first$/,
  );
  const calls = await sentTo(page);
  expect(calls).toContain("media_player.demo_s_big");
  expect(calls).not.toContain("media_player.demo_s_asks");
  await expect(all).toHaveCount(0);
  expect(
    await page.evaluate(() => {
      let now = document.activeElement;
      while (now?.shadowRoot?.activeElement) now = now.shadowRoot.activeElement;
      return now?.className;
    }),
  ).toBe("foot");
  await axe(page);
});

test("a button that goes does not become the next one", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const at = page.locator("snugboard-media-page");
  await at.getByRole("button", { name: /^Turn off: Television/ }).focus();
  await listen(cardOf(page, "big"));
  await tell(page, "media_player.demo_tv", { value: "unavailable" });
  await expect(at.getByRole("button", { name: /^Turn off: Television/ })).toHaveCount(0);
  await expect.poll(async () => (await focusOf(page)).tag).toBe("div");
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  expect(await sent(page)).toEqual([]);
});

test("a station that left the list has no button, and the focus is not on another one", async ({
  page,
}) => {
  await page.goto(`${MEDIA}&lang=en`);
  const at = page.locator("snugboard-media-page");
  await at.getByRole("button", { name: "Radio", exact: true }).click();
  const stations = at.getByRole("group", { name: "Radio" }).getByRole("button");
  await expect(stations).toHaveCount(2);
  await stations.first().focus();
  await listen(cardOf(page, "big"));
  await tell(page, "media_player.demo_s_big", {
    attributes: { source_list: ["Radio <i>South</i>", "Line in"] },
  });
  // One is left: that is the button itself, and the one with the focus is gone.
  await expect(stations).toHaveCount(0);
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
  expect(await sent(page)).toEqual([]);
  await at.getByRole("button", { name: "Radio", exact: true }).click();
  await expect.poll(() => sent(page)).toEqual(['select_source {"source":"Radio <i>South</i>"}']);
  await tell(page, "media_player.demo_s_big", { attributes: { source_list: ["Line in"] } });
  await expect(at.getByRole("button", { name: "Radio", exact: true })).toHaveCount(0);
});

test("the question for joining names the speaker that asks first", async ({ page }) => {
  await page.goto(`${MEDIA}&lang=en`);
  const name = page.getByRole("dialog").locator(".name");
  const cancel = page.getByRole("dialog").getByRole("button", { name: "Cancel" });
  await row(cardOf(page, "big"), "asks").getByRole("switch").click();
  await expect(name).toHaveText("A speaker that asks first");
  await cancel.click();
  // The other way around: the one that leads asks first.
  const asks = cardOf(page, "asks");
  await asks.getByRole("button", { name: /^Speakers/ }).click();
  await row(asks, "bath").getByRole("switch").click();
  await expect(name).toHaveText("A speaker that asks first");
  await cancel.click();
});

test("with a key too a slider on Home does not become the other one", async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 800, height: 2400 });
  await page.goto(`${SETTINGS}&lang=en`);
  const card = page.locator("snugboard-arrange snugboard-group-card");
  const own = card.getByRole("slider", { name: "Volume: Living room" });
  await whole(card).focus();
  await listen(card);
  // The group ends: the focus is on the card, and a key does nothing.
  await report(page, { big: ["big"], small: ["small"] });
  await expect(own).toBeVisible();
  await expect.poll(() => focusOf(page)).toMatchObject({ tag: "div", card: "big" });
  await page.keyboard.press("ArrowRight");
  // A group begins: the slider with the focus stays what it is, until the focus goes.
  await own.focus();
  await report(page, { big: ["big", "small"], small: ["big", "small"] });
  await expect(own).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => sent(page)).toEqual(['volume_set {"volume_level":0.61}']);
  await own.blur();
  await expect(whole(card)).toBeVisible();
  await expect(own).toHaveCount(0);
});
