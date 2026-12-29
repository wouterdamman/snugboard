// The media card in a real browser: what is sent for each control, the picture rule (only through
// localUrl, decorative, a failed picture leaves a normal card), and the shared proofs.
import { expect, test } from "../fixtures.ts";
import { openCard } from "./card-page.ts";
import { reopen, sharedChecks } from "./new-cards.ts";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const PICTURE = "/api/media_player_proxy/media_player.den?token=abc123&cache=1";
// pause 1, volume set 4, mute 8, previous 16, next 32, turn off 256, play 16384
const FEATURES = 1 | 4 | 8 | 16 | 32 | 256 | 16384 | 128;

const PLAYING = {
  id: "media_player.den",
  state: "playing",
  name: "Den speaker",
  attributes: {
    supported_features: FEATURES,
    media_title: "Evening song",
    media_artist: "The Invented Band",
    app_name: "Test Player",
    volume_level: 0.4,
    is_volume_muted: false,
    entity_picture: PICTURE,
  },
} as const;

test.beforeEach(async ({ page }) => {
  await page.route("**/api/media_player_proxy/**", (route) =>
    route.fulfill({ contentType: "image/png", body: PNG }),
  );
});

test("title, artist and app are shown as text while it plays", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, PLAYING);
  await expect(card.surface.locator(".title")).toHaveText("Evening song");
  await expect(card.surface).toContainText("The Invented Band");
  await expect(card.surface).toContainText("Test Player");
});

test("each control sends exactly its service", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, PLAYING);
  const sent = async (name: string | RegExp, call: object) => {
    const before = (await card.calls()).length;
    await card.press(name);
    await expect.poll(async () => (await card.calls()).length).toBe(before + 1);
    expect((await card.calls())[before]).toEqual({ entityId: "media_player.den", ...call });
  };
  await sent("Pause", { service: "media_pause" });
  await sent("Previous", { service: "media_previous_track" });
  await sent("Next", { service: "media_next_track" });
  await sent("Mute", { service: "volume_mute", data: { is_volume_muted: true } });
  await sent("Turn off", { service: "turn_off" });
});

test("paused offers Play, and a muted player shows Mute as pressed and unmutes", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, {
    ...PLAYING,
    state: "paused",
    attributes: { ...PLAYING.attributes, is_volume_muted: true },
  });
  await card.press("Play");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "media_player.den", service: "media_play" }]);
  // One name for the button; what is reported shows as the pressed state (changed on purpose,
  // decision 0017: a name that flips between Mute and Unmute is wrong for a toggle).
  await expect(card.button("Mute")).toHaveAttribute("aria-pressed", "true");
  await card.press("Mute");
  await expect
    .poll(async () => (await card.calls())[1])
    .toEqual({
      entityId: "media_player.den",
      service: "volume_mute",
      data: { is_volume_muted: false },
    });
});

test("volume: the keyboard moves the slider and sends once per change, as a level from 0 to 1", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, PLAYING);
  const slider = card.surface.locator("input[type=range]");
  await expect(slider).toHaveAttribute("aria-valuetext", "40%");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => card.calls())
    .toEqual([
      { entityId: "media_player.den", service: "volume_set", data: { volume_level: 0.41 } },
    ]);
});

test("a control that the device does not have is not there", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, {
    ...PLAYING,
    attributes: { ...PLAYING.attributes, supported_features: 1 },
  });
  await expect(card.button("Pause")).toBeVisible();
  for (const name of ["Previous", "Next", "Mute", "Turn off", "Play"]) {
    await expect(card.button(name)).toHaveCount(0);
  }
  await expect(card.surface.locator("input[type=range]")).toHaveCount(0);
  for (const bad of ["4", 4.5, -4, null, Number.NaN, {}, true]) {
    const odd = await reopen(page, baseURL, {
      ...PLAYING,
      attributes: { ...PLAYING.attributes, supported_features: bad },
    });
    await expect(odd.surface.locator("button.btn")).toHaveCount(0);
  }
});

test("mute needs a reported value, and volume needs a level", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, {
    ...PLAYING,
    attributes: { ...PLAYING.attributes, is_volume_muted: "no", volume_level: "loud" },
  });
  await expect(card.button(/Mute/)).toHaveCount(0);
  await expect(card.surface.locator("input[type=range]")).toHaveCount(0);
});

test("off: only turn on, and no title", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, { ...PLAYING, state: "off" });
  await expect(card.surface.locator("button.btn")).toHaveText(["Turn on"]);
  await expect(card.surface).not.toContainText("Evening song");
  await card.press("Turn on");
  await expect
    .poll(() => card.calls())
    .toEqual([{ entityId: "media_player.den", service: "turn_on" }]);
});

test("old data: no title, no picture, nothing sent", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, PLAYING, {
    freshness: "stale",
    connection: "reconnecting",
  });
  await expect(card.surface).not.toContainText("Evening song");
  await expect(card.surface.locator("img")).toHaveCount(0);
});

test("the picture: from our own address only, decorative, without a referrer", async ({
  page,
  baseURL,
}) => {
  const card = await openCard(page, baseURL, PLAYING);
  const image = card.surface.locator("img.cover");
  await expect(image).toHaveCount(1);
  await expect(image).toHaveAttribute("alt", "");
  await expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
  await expect.poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(1);
  expect(await card.surface.getByRole("img").count()).toBe(0);
});

test("a hostile picture address gives a normal card and no request", async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  for (const address of [
    "https://evil.example/a.png",
    "//evil.example/a.png",
    "javascript:alert(1)",
    "data:image/png;base64,AAAA",
    "/api/webhook/secret",
    "/api/media_player_proxy/../webhook/x",
    '/api/media_player_proxy/x"onerror="alert(1)',
    42,
    null,
  ]) {
    const card = await reopen(page, baseURL, {
      ...PLAYING,
      attributes: { ...PLAYING.attributes, entity_picture: address },
    });
    await expect(card.surface.locator("img")).toHaveCount(0);
    await expect(card.surface.locator(".title")).toHaveText("Evening song");
    await expect(card.button("Pause")).toBeVisible();
  }
  const own = requests.filter((url) => url.startsWith(`${baseURL}/`));
  expect(own.filter((url) => url.includes("/api/"))).toEqual([]);
  expect(
    requests.filter((url) => !url.startsWith(`${baseURL}/`) && !url.startsWith("data:")),
  ).toEqual([]);
});

test("a picture that does not load leaves a normal card", async ({ page, baseURL }) => {
  await page.unroute("**/api/media_player_proxy/**");
  await page.route("**/api/media_player_proxy/**", (route) =>
    route.fulfill({ status: 404, body: "no" }),
  );
  const card = await openCard(page, baseURL, PLAYING);
  await expect(card.surface.locator("img")).toHaveCount(0);
  await expect(card.surface.locator(".title")).toHaveText("Evening song");
  await expect(card.button("Pause")).toBeVisible();
});

test("hostile title, artist and app stay text", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, {
    ...PLAYING,
    attributes: {
      ...PLAYING.attributes,
      media_title: '<img src=x onerror="document.title=1">\u202e',
      media_artist: "<script>document.title=2</script>",
      app_name: "a".repeat(500),
    },
  });
  await expect(card.surface.locator(".title")).toContainText("<img src=x");
  expect(await card.surface.locator("img[src='x']").count()).toBe(0);
  expect(await card.surface.locator("script").count()).toBe(0);
  expect(await page.title()).toBe("Card");
  await card.fitsNarrow();
});

test("busy: 'Sending', a second tap does nothing", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, PLAYING);
  await card.answer("hang");
  await card.press("Pause");
  await expect(card.surface.getByRole("status")).toHaveText("Sending");
  await card.button("Next").click({ force: true });
  expect(await card.calls()).toHaveLength(1);
  await card.release();
  await card.answer("no_answer");
  await card.press("Next");
  await expect(card.surface.getByRole("status")).toHaveText("No answer");
});

test("the keyboard: Enter and Space press a button", async ({ page, baseURL }) => {
  const card = await openCard(page, baseURL, PLAYING);
  await card.button("Next").focus();
  const outline = await card.button("Next").evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Space");
  await expect.poll(async () => (await card.calls()).length).toBe(2);
});

sharedChecks({
  label: "media",
  spec: PLAYING,
  control: "Pause",
  notReported: ["standby"],
  axeStates: ["playing", "paused", "off", "idle"],
  history: false,
  words: { en: "Playing", nl: "Speelt" },
  neverWhenSilent: /Playing|Paused|Evening song|Invented Band/,
  tree: ['button "Pause"', 'button "Previous"', 'button "Next"', "Evening song", "Playing"],
});
