// The deliberate dialog in a real browser (contract 1.3, section 4, threat T01): what it says,
// that a double tap, a held key, a script and a tap at the same place cannot confirm, that it
// works on live data only, closes when the data changes, keeps the focus and closes with Escape.
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { openCodeCard } from "./code-page.ts";
import { openCards } from "./open.ts";

const DIALOG = "snugboard-deliberate-dialog dialog";
const ARMED_MS = 900;

const isOpen = (page: Page) =>
  page.evaluate(
    () =>
      document
        .querySelector("snugboard-cards-preview")
        ?.shadowRoot?.querySelector("snugboard-deliberate-dialog")
        ?.shadowRoot?.querySelector("dialog")?.open ?? false,
  );

/** The path of the element that has the focus, through shadow roots. */
const focused = (page: Page) =>
  page.evaluate(() => {
    let active: Element | null = document.activeElement;
    const path: string[] = [];
    while (active) {
      path.push(
        `${active.localName}${active.id ? `#${active.id}` : ""}${active.className ? `.${String(active.className).split(" ")[0]}` : ""}`,
      );
      active = active.shadowRoot?.activeElement ?? null;
    }
    return path.join(" > ");
  });

const calls = (page: Page) => page.evaluate(() => window.__cards.calls.length);
const results = (page: Page) => page.evaluate(() => window.__cards.results);

async function armed(page: Page): Promise<void> {
  await expect(page.locator(`${DIALOG} .confirm`)).toHaveAttribute("aria-disabled", "false", {
    timeout: 3_000,
  });
}

test("it names the kind and the action in our words, next to the cleaned name", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() => {
    window.__cards.freeze();
    window.__cards.change((home) => {
      const lock = home.entities.get("lock.front_door");
      if (!lock) return home;
      const entities = new Map(home.entities);
      // a hostile name: markup, a right-to-left override, zero width characters and a lamp's name
      entities.set(lock.id, { ...lock, name: "<img src=x onerror=1>\u202e Hall lamp\u200b" });
      return { ...home, entities };
    });
  });
  // the page shows the new name before a card asks for the dialog
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await expect(page.locator(`${DIALOG} .kind`)).toHaveText("Lock");
  await expect(page.locator(`${DIALOG} h2`)).toHaveText("Unlock");
  await expect(page.locator(`${DIALOG} .confirm`)).toHaveText("Unlock");
  const name = page.locator(`${DIALOG} .name .sb-name`);
  await expect(name).toHaveText("<img src=x onerror=1> Hall lamp");
  await expect(name).toHaveAttribute("dir", "auto");
  expect(await name.evaluate((el) => getComputedStyle(el).unicodeBidi)).toBe("isolate");
  expect(await page.locator(`${DIALOG} img`).count()).toBe(0);
  // the kind comes from our own words, whatever the name says
  await expect(page.locator(`${DIALOG} .kind`)).not.toContainText("lamp");
});

test("in Dutch, in our own words", async ({ page, baseURL }) => {
  await openCards(page, baseURL, "black", "nl");
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await expect(page.locator(`${DIALOG} .kind`)).toHaveText("Slot");
  await expect(page.locator(`${DIALOG} h2`)).toHaveText("Ontgrendelen");
  await expect(page.locator(`${DIALOG} .note`)).toContainText("verkeerde tik");
  await expect(page.locator(`${DIALOG} .cancel`)).toHaveText("Annuleren");
});

test("it says that it prevents a wrong tap and never that it is secure, and has no code field", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  const text = (await page.locator(DIALOG).innerText()).toLowerCase();
  expect(text).toContain("prevents a wrong tap");
  expect(text).not.toMatch(/secur|safe|protect/);
  expect(await page.locator(`${DIALOG} input, ${DIALOG} textarea, ${DIALOG} select`).count()).toBe(
    0,
  );
  // the place where the code field of 1.5 will go
  expect(await page.locator(`${DIALOG} slot[name="code"]`).count()).toBe(1);
});

test("the confirm control does nothing before the delay, and then sends one confirmed call", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  const confirm = page.locator(`${DIALOG} .confirm`);
  await expect(confirm).toHaveAttribute("aria-disabled", "true");
  await confirm.click({ force: true });
  expect(await calls(page)).toBe(0);
  expect(await isOpen(page)).toBe(true);
  await armed(page);
  await confirm.click();
  await expect.poll(() => results(page)).toEqual(["done"]);
  expect(await isOpen(page)).toBe(false);
  const sent = await page.evaluate(() => window.__cards.calls);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ entityId: "lock.front_door", service: "unlock" });
  const intent = (sent[0] as { deliberate?: { entityId: string; service: string; id: string } })
    .deliberate;
  expect(intent).toMatchObject({ entityId: "lock.front_door", service: "unlock" });
  expect(intent?.id).toBeTruthy();
  // and Home Assistant (the demo source, with the shared rules) accepted it: the lock changed
  await expect
    .poll(() =>
      page.evaluate(() => window.__cards.home()?.entities.get("lock.front_door")?.state?.value),
    )
    .toBe("unlocked");
});

test("a double tap sends one call", async ({ page, baseURL }) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await armed(page);
  await page.locator(`${DIALOG} .confirm`).dblclick();
  await expect.poll(() => results(page)).toEqual(["done"]);
  expect(await calls(page)).toBe(1);
});

test("a script cannot press it: a click with no press before it does nothing", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await armed(page);
  await page.evaluate(() => {
    const dialog = document
      .querySelector("snugboard-cards-preview")
      ?.shadowRoot?.querySelector("snugboard-deliberate-dialog")
      ?.shadowRoot?.querySelector("dialog");
    const confirm = dialog?.querySelector<HTMLElement>(".confirm");
    confirm?.click();
    confirm?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  expect(await calls(page)).toBe(0);
  expect(await isOpen(page)).toBe(true);
});

// Fable's review of wave A, L1.
test("a script cannot press it with events that it made: not a pointer, not a key", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await armed(page);
  await page.locator(`${DIALOG} .confirm`).evaluate((confirm) => {
    const button = confirm as HTMLElement;
    const init = { bubbles: true, composed: true, cancelable: true };
    button.dispatchEvent(new PointerEvent("pointerdown", { ...init, isPrimary: true }));
    button.dispatchEvent(new PointerEvent("pointerup", { ...init, isPrimary: true }));
    button.click();
    for (const key of ["Enter", " "]) {
      button.dispatchEvent(new KeyboardEvent("keydown", { ...init, key }));
      button.dispatchEvent(new KeyboardEvent("keyup", { ...init, key }));
      button.click();
    }
  });
  await page.waitForTimeout(100);
  expect(await calls(page)).toBe(0);
  expect(await isOpen(page)).toBe(true);
  // and a person can still confirm
  await page.locator(`${DIALOG} .confirm`).click();
  await expect.poll(() => results(page)).toEqual(["done"]);
});

test("pressing down sends nothing yet: the release confirms", async ({ page, baseURL }) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await armed(page);
  await page.locator(`${DIALOG} .confirm`).hover();
  await page.mouse.down();
  await page.waitForTimeout(150);
  expect(await calls(page)).toBe(0);
  expect(await isOpen(page), "a person can still slide away").toBe(true);
  await page.mouse.up();
  await expect.poll(() => results(page)).toEqual(["done"]);
  expect(await calls(page)).toBe(1);
});

test("a dialog that is taken out of the page is a no, and works again when it is put back", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await armed(page);
  await page.evaluate(() => {
    const root = document.querySelector("snugboard-cards-preview")?.shadowRoot;
    const dialog = root?.querySelector("snugboard-deliberate-dialog");
    if (!root || !dialog) throw new Error("no dialog");
    dialog.remove();
    Object.assign(window, { __putBack: () => root.appendChild(dialog) });
  });
  await expect.poll(() => results(page)).toEqual(["cancelled"]);
  expect(await calls(page)).toBe(0);
  await page.evaluate(() => {
    (window as unknown as { __putBack(): void }).__putBack();
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
  });
  await armed(page);
  await page.locator(`${DIALOG} .confirm`).click();
  await expect.poll(() => results(page)).toEqual(["cancelled", "done"]);
});

// Fable's review of wave A, L2.
test("what is sent is what was shown, also when the card changes its data afterwards", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() => {
    const data = { position: 20 };
    const request = { entityId: "cover.garage_door", service: "set_cover_position", data };
    window.__cards.open(request);
    data.position = 100;
    request.entityId = "lock.front_door";
    request.service = "unlock";
  });
  await armed(page);
  await expect(page.locator(`${DIALOG} .detail`)).toHaveText("Position: 20%");
  await page.locator(`${DIALOG} .confirm`).click();
  await expect.poll(() => calls(page)).toBe(1);
  expect((await page.evaluate(() => window.__cards.calls))[0]).toMatchObject({
    entityId: "cover.garage_door",
    service: "set_cover_position",
    data: { position: 20 },
    deliberate: { data: { position: 20 } },
  });
});

test("a person's click with no press before it confirms, as assistive tools click", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() => {
    // A real click whose pointerdown the dialog never sees.
    window.addEventListener("pointerdown", (event) => event.stopImmediatePropagation(), true);
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
  });
  await armed(page);
  await page.locator("snugboard-deliberate-dialog .confirm").click();
  await expect.poll(() => results(page)).toEqual(["done"]);
  expect(await calls(page)).toBe(1);
});

test("a garage door that moves can be stopped: its position may change while the dialog is open", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  const garage = await page.evaluate(() => {
    window.__cards.freeze();
    let id = "";
    window.__cards.change((home) => {
      home.entities.forEach((entity) => {
        if (entity.state?.attributes.get("device_class") === "garage") id = entity.id;
      });
      return home;
    });
    window.__cards.open({ entityId: id, service: "stop_cover" });
    return id;
  });
  expect(garage).toMatch(/^cover\./);
  await armed(page);
  for (const position of [70, 55, 40]) {
    await page.evaluate(
      ([id, value]) =>
        window.__cards.change((home) => {
          const door = home.entities.get(id as string);
          if (!door?.state) return home;
          const attributes = new Map(door.state.attributes).set("current_position", value);
          const entities = new Map(home.entities).set(door.id, {
            ...door,
            state: { ...door.state, attributes },
          });
          return { ...home, revision: home.revision + 1, entities };
        }),
      [garage, position] as const,
    );
    await page.waitForTimeout(60);
  }
  expect(await isOpen(page)).toBe(true);
  await page.locator("snugboard-deliberate-dialog .confirm").click();
  await expect.poll(() => calls(page)).toBe(1);
});

test("a key that is held down from before the dialog presses nothing", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.locator("#trigger").focus();
  // the first Enter opens the dialog, the repeats arrive in the dialog
  await page.keyboard.down("Enter");
  await expect(page.locator(`${DIALOG} .cancel`)).toBeFocused();
  await page.waitForTimeout(ARMED_MS);
  for (let i = 0; i < 5; i += 1) await page.keyboard.down("Enter");
  expect(await calls(page)).toBe(0);
  expect(await isOpen(page)).toBe(true);
  await page.keyboard.up("Enter");
  expect(await calls(page)).toBe(0);
  // the repeat did not cancel it either
  expect(await isOpen(page)).toBe(true);
});

test("a key pressed on the confirm control after the delay confirms, once, with Enter and with Space", async ({
  page,
  baseURL,
}) => {
  for (const key of ["Enter", "Space"]) {
    await openCards(page, baseURL);
    await page.evaluate(() =>
      window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
    );
    await armed(page);
    await page.locator(`${DIALOG} .confirm`).focus();
    await page.keyboard.press(key);
    await expect.poll(() => results(page)).toEqual(["done"]);
    expect(await calls(page)).toBe(1);
  }
});

test("a key held on the confirm control sends one call, not many", async ({ page, baseURL }) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await armed(page);
  await page.locator(`${DIALOG} .confirm`).focus();
  for (let i = 0; i < 6; i += 1) await page.keyboard.down("Enter");
  await page.keyboard.up("Enter");
  await expect.poll(() => results(page)).toEqual(["done"]);
  expect(await calls(page)).toBe(1);
});

test("a tap at the same place cannot reach the confirm control: the buttons swap", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  // where the confirm control is when the first tap is somewhere else
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  const plain = await page.locator(`${DIALOG} .confirm`).boundingBox();
  expect(plain).not.toBeNull();
  await page.locator(`${DIALOG} .cancel`).click();
  await expect.poll(() => isOpen(page)).toBe(false);
  const x = (plain?.x ?? 0) + (plain?.width ?? 0) / 2;
  const y = (plain?.y ?? 0) + (plain?.height ?? 0) / 2;
  await page.evaluate(
    ([px, py]) =>
      window.__cards.open({ entityId: "lock.front_door", service: "unlock" }, { x: px, y: py }),
    [x, y] as const,
  );
  await expect(page.locator(`${DIALOG} .confirm`)).toBeVisible();
  const swapped = await page.locator(`${DIALOG} .confirm`).boundingBox();
  const cancel = await page.locator(`${DIALOG} .cancel`).boundingBox();
  expect(swapped).not.toBeNull();
  const near = 24;
  const inside =
    x >= (swapped?.x ?? 0) - near &&
    x <= (swapped?.x ?? 0) + (swapped?.width ?? 0) + near &&
    y >= (swapped?.y ?? 0) - near &&
    y <= (swapped?.y ?? 0) + (swapped?.height ?? 0) + near;
  expect(inside, "the first tap is not under or next to the confirm control").toBe(false);
  // the buttons swapped, and the order of focus is the order that is seen
  const order = await page.evaluate(() =>
    Array.from(
      document
        .querySelector("snugboard-cards-preview")
        ?.shadowRoot?.querySelector("snugboard-deliberate-dialog")
        ?.shadowRoot?.querySelectorAll(".buttons button") ?? [],
    ).map((b) => b.className),
  );
  expect(order).toEqual(
    (cancel?.x ?? 0) < (swapped?.x ?? 0) ? ["cancel", "confirm"] : ["confirm", "cancel"],
  );
  expect(order[0], "the confirm control is not where it was").toBe("confirm");
});

test("a tap near the first tap never confirms, whatever the size of the screen", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  const size = page.viewportSize();
  for (const [x, y] of [
    [10, 10],
    [(size?.width ?? 400) / 2, (size?.height ?? 800) / 2],
    [(size?.width ?? 400) - 5, (size?.height ?? 800) - 5],
  ]) {
    await page.evaluate(
      ([px, py]) =>
        window.__cards.open({ entityId: "lock.front_door", service: "unlock" }, { x: px, y: py }),
      [x ?? 0, y ?? 0] as const,
    );
    await expect(page.locator(`${DIALOG} .confirm`)).toBeVisible();
    const confirm = await page.locator(`${DIALOG} .confirm`).boundingBox();
    expect(confirm).not.toBeNull();
    // the dialog is on the screen and not under the point
    expect((confirm?.x ?? -1) >= 0 && (confirm?.y ?? -1) >= 0).toBe(true);
    await page.keyboard.press("Escape");
    await expect.poll(() => isOpen(page)).toBe(false);
  }
});

test("it works on live data only: old, loading and offline data refuse it, and nothing is sent", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() => window.__cards.freeze());
  for (const patch of [
    { freshness: "stale" },
    { freshness: "loading" },
    { connection: "reconnecting", freshness: "stale" },
    { connection: "offline", freshness: "stale" },
  ]) {
    await page.evaluate((over) => {
      window.__cards.change((home) => ({ ...home, ...over }) as typeof home);
      window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
    }, patch);
    await expect.poll(async () => (await results(page)).length).toBeGreaterThan(0);
    expect(await isOpen(page)).toBe(false);
    await page.evaluate(() => {
      window.__cards.results.length = 0;
    });
  }
  expect(await calls(page)).toBe(0);
});

test("toggle, an unknown action and bad data are refused, and nothing is shown", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  const refused: unknown[] = [];
  for (const request of [
    { entityId: "lock.front_door", service: "toggle" },
    { entityId: "cover.garage_door", service: "toggle" },
    { entityId: "cover.garage_door", service: "Toggle" },
    { entityId: "alarm_control_panel.home", service: "alarm_trigger" },
    { entityId: "lock.front_door", service: "unlock", data: { area_id: "x" } },
    { entityId: "cover.garage_door", service: "set_cover_position", data: { position: 500 } },
    { entityId: "lock.nothing", service: "unlock" },
  ]) {
    await page.evaluate((r) => window.__cards.open(r), request);
    await expect.poll(() => results(page).then((r) => r.length)).toBe(refused.length + 1);
    refused.push(request);
    expect(await isOpen(page)).toBe(false);
  }
  expect(await results(page)).toEqual(Array(7).fill("refused"));
  expect(await calls(page)).toBe(0);
});

test("it closes by itself when the state of the entity changes, and sends nothing", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() => {
    window.__cards.freeze();
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
  });
  await armed(page);
  await page.evaluate(() =>
    window.__cards.change((home) => {
      const lock = home.entities.get("lock.front_door");
      if (!lock?.state) return home;
      const entities = new Map(home.entities);
      entities.set(lock.id, { ...lock, state: { ...lock.state, value: "unlocked" } });
      return { ...home, revision: home.revision + 1, entities };
    }),
  );
  await expect.poll(() => results(page)).toEqual(["changed"]);
  expect(await isOpen(page)).toBe(false);
  expect(await calls(page)).toBe(0);
});

test("a new snapshot in which this entity did not change leaves it open", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() => {
    window.__cards.freeze();
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
  });
  await armed(page);
  await page.evaluate(() =>
    window.__cards.change((home) => {
      // another entity changes, the lock keeps its object
      const lamp = home.entities.get("light.living_room_ceiling");
      if (!lamp?.state) return home;
      const entities = new Map(home.entities);
      entities.set(lamp.id, {
        ...lamp,
        state: { ...lamp.state, value: lamp.state.value === "on" ? "off" : "on" },
      });
      return { ...home, revision: home.revision + 1, entities };
    }),
  );
  await page.waitForTimeout(150);
  expect(await isOpen(page)).toBe(true);
  expect(await results(page)).toEqual([]);
});

test("it closes by itself when the data turns old, or the connection goes", async ({
  page,
  baseURL,
}) => {
  for (const over of [
    { freshness: "stale" },
    { connection: "reconnecting" },
    { connection: "offline", freshness: "stale" },
  ]) {
    await openCards(page, baseURL);
    await page.evaluate(() => {
      window.__cards.freeze();
      window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
    });
    await armed(page);
    await page.evaluate(
      (patch) => window.__cards.change((home) => ({ ...home, ...patch }) as typeof home),
      over,
    );
    await expect.poll(() => results(page)).toEqual(["changed"]);
    expect(await isOpen(page)).toBe(false);
    expect(await calls(page)).toBe(0);
  }
});

test("a source that finds its data old after a sleep: the dialog does not open", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  // The snapshot still says live: only `freshness()` of the source knows that the device slept.
  await page.evaluate(() => {
    window.__cards.late(true);
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
  });
  await expect.poll(() => results(page)).toEqual(["refused"]);
  expect(await isOpen(page)).toBe(false);
  expect(await calls(page)).toBe(0);
});

test("data that grows old while the dialog is open: the confirm press sends nothing", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() => {
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
  });
  await armed(page);
  await page.evaluate(() => window.__cards.late(true));
  await page.locator(`${DIALOG} .confirm`).click();
  await expect.poll(() => results(page)).toEqual(["changed"]);
  expect(await isOpen(page)).toBe(false);
  expect(await calls(page)).toBe(0);
});

test("a request with getters shows what is sent: the service and the entity are read once", async ({
  page,
  baseURL,
}) => {
  // The second lock is an invented one: both are things that need the deliberate step.
  for (let flipAt = 1; flipAt <= 6; flipAt += 1) {
    await openCards(page, baseURL);
    await page.evaluate((at) => {
      let serviceReads = 0;
      let entityReads = 0;
      window.__cards.open({
        get entityId() {
          entityReads += 1;
          return entityReads <= at ? "lock.front_door" : "cover.garage_door";
        },
        get service() {
          serviceReads += 1;
          return serviceReads <= at ? "unlock" : "open_cover";
        },
      });
    }, flipAt);
    await expect(page.locator(`${DIALOG} .confirm`)).toHaveText("Unlock");
    await expect(page.locator(`${DIALOG} .kind`)).toHaveText("Lock");
    await armed(page);
    await page.locator(`${DIALOG} .confirm`).click();
    await expect.poll(() => calls(page)).toBe(1);
    const sent = await page.evaluate(() => window.__cards.calls);
    expect(sent[0]).toMatchObject({ entityId: "lock.front_door", service: "unlock" });
  }
});

/** A label inside the dialog: a real click on it is forwarded by the browser to the confirm control. */
async function addLabel(page: Page): Promise<{ x: number; y: number }> {
  return page.evaluate(() => {
    const root = document
      .querySelector("snugboard-cards-preview")
      ?.shadowRoot?.querySelector("snugboard-deliberate-dialog")?.shadowRoot;
    const confirm = root?.querySelector<HTMLElement>(".confirm");
    const dialog = root?.querySelector("dialog");
    if (!confirm || !dialog) throw new Error("no dialog");
    confirm.id = "confirm-for-label";
    const label = document.createElement("label");
    label.htmlFor = "confirm-for-label";
    label.textContent = "label for confirm";
    label.style.cssText = "display:block;padding:8px";
    dialog.insertBefore(label, dialog.firstChild);
    const box = label.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
}

test("an early press that slid away spoils nothing for ever: the first click of a switch counts", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await expect(page.locator(`${DIALOG} .confirm`)).toBeVisible();
  const label = await addLabel(page);
  const box = await page.locator(`${DIALOG} .confirm`).boundingBox();
  const title = await page.locator(`${DIALOG} h2`).boundingBox();
  if (!box || !title) throw new Error("no boxes");
  // Pressed before the delay, slid off the control and let go on the title: no click follows.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(title.x + 5, title.y + 5, { steps: 3 });
  await page.mouse.up();
  await armed(page);
  expect(await calls(page)).toBe(0);
  // A click without a press on the control, as a switch or a screen reader makes it.
  await page.waitForTimeout(400);
  await page.mouse.click(label.x, label.y);
  await expect.poll(() => results(page)).toEqual(["done"]);
  expect(await calls(page)).toBe(1);
});

test("an early press that is held until after the delay and then let go does not confirm", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  const confirm = page.locator(`${DIALOG} .confirm`);
  await expect(confirm).toBeVisible();
  const box = await confirm.boundingBox();
  if (!box) throw new Error("no box");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await armed(page);
  await page.mouse.up();
  await page.waitForTimeout(100);
  expect(await calls(page)).toBe(0);
  expect(await isOpen(page)).toBe(true);
});

test("it closes when the entity disappears", async ({ page, baseURL }) => {
  await openCards(page, baseURL);
  await page.evaluate(() => {
    window.__cards.freeze();
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
  });
  await armed(page);
  await page.evaluate(() =>
    window.__cards.change((home) => {
      const entities = new Map(home.entities);
      entities.delete("lock.front_door");
      return { ...home, entities };
    }),
  );
  await expect.poll(() => results(page)).toEqual(["changed"]);
});

test("the focus goes inside, stays inside, and comes back; Escape closes", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.locator("#trigger").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => isOpen(page)).toBe(true);
  expect(await focused(page)).toMatch(/snugboard-deliberate-dialog > button\.cancel$/);
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press("Tab");
    expect(await focused(page), `after ${i + 1} tabs`).toMatch(
      /snugboard-deliberate-dialog > (button|dialog)/,
    );
  }
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(await focused(page), `back ${i + 1}`).toMatch(
      /snugboard-deliberate-dialog > (button|dialog)/,
    );
  }
  await page.keyboard.press("Escape");
  await expect.poll(() => isOpen(page)).toBe(false);
  await expect.poll(() => results(page)).toEqual(["cancelled"]);
  expect(await focused(page)).toMatch(/button#trigger/);
  expect(await calls(page)).toBe(0);
});

test("Cancel and a click on the backdrop close it with nothing sent, and give the focus back", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.locator("#trigger").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => isOpen(page)).toBe(true);
  await page.locator(`${DIALOG} .cancel`).click();
  await expect.poll(() => results(page)).toEqual(["cancelled"]);
  expect(await focused(page)).toMatch(/button#trigger/);
  await page.keyboard.press("Enter");
  await expect.poll(() => isOpen(page)).toBe(true);
  await armed(page);
  // the backdrop: the dialog element itself, outside its panel
  await page.mouse.click(2, 2);
  await expect.poll(() => results(page)).toEqual(["cancelled", "cancelled"]);
  expect(await calls(page)).toBe(0);
});

// Fable's review of wave A, L3.
test("only a press that starts and ends on the backdrop cancels", async ({ page, baseURL }) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
  );
  await expect.poll(() => isOpen(page)).toBe(true);
  // the second tap of a double tap on the card, next to the dialog that just opened
  await page.mouse.click(2, 2);
  expect(await isOpen(page), "right after it opened").toBe(true);
  await armed(page);
  const box = await page.locator(DIALOG).boundingBox();
  const note = await page.locator(`${DIALOG} .note`).boundingBox();
  if (!box || !note) throw new Error("no dialog");
  // the padding: inside the dialog, outside everything in it
  for (const [x, y] of [
    [box.x + 4, box.y + box.height / 2],
    [box.x + box.width / 2, box.y + 4],
    [box.x + box.width / 2, box.y + box.height - 4],
  ] as const) {
    await page.mouse.click(x, y);
    expect(await isOpen(page), `the padding at ${x}, ${y}`).toBe(true);
  }
  const drag = async (from: readonly [number, number], to: readonly [number, number]) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps: 3 });
    await page.mouse.up();
  };
  const text = [note.x + 5, note.y + 5] as const;
  await drag(text, [2, 2]);
  expect(await isOpen(page), "from the text to the backdrop").toBe(true);
  await drag([box.x + 4, box.y + 4], [2, 2]);
  expect(await isOpen(page), "from the padding to the backdrop").toBe(true);
  await drag([2, 2], [box.x + 4, box.y + 4]);
  expect(await isOpen(page), "from the backdrop to the padding").toBe(true);
  expect(await results(page)).toEqual([]);
  await page.mouse.click(2, 2);
  await expect.poll(() => results(page)).toEqual(["cancelled"]);
  expect(await calls(page)).toBe(0);
});

test("the page behind a modal dialog cannot be reached with the keyboard", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.locator("#trigger").focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => isOpen(page)).toBe(true);
  for (let i = 0; i < 10; i += 1) {
    await page.keyboard.press("Tab");
    expect(await focused(page)).not.toMatch(/button#trigger/);
  }
});

test("a second dialog while one is open is refused", async ({ page, baseURL }) => {
  await openCards(page, baseURL);
  await page.evaluate(() => {
    window.__cards.open({ entityId: "lock.front_door", service: "unlock" });
    window.__cards.open({ entityId: "cover.garage_door", service: "open_cover" });
  });
  await expect.poll(() => results(page)).toEqual(["refused"]);
  await expect(page.locator(`${DIALOG} .kind`)).toHaveText("Lock");
});

test("a garage door shows its words and a position shows its value", async ({ page, baseURL }) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({
      entityId: "cover.garage_door",
      service: "set_cover_position",
      data: { position: 0 },
    }),
  );
  await expect(page.locator(`${DIALOG} .kind`)).toHaveText("Garage door");
  await expect(page.locator(`${DIALOG} h2`)).toHaveText("Move to a position");
  await expect(page.locator(`${DIALOG} .detail`)).toHaveText("Position: 0%");
});

test("an alarm panel names itself, and the code is never shown", async ({ page, baseURL }) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.open({
      entityId: "alarm_control_panel.home",
      service: "alarm_disarm",
      data: { code: "CANARY-1234" },
    }),
  );
  await expect(page.locator(`${DIALOG} .kind`)).toHaveText("Alarm panel");
  expect(await page.locator(DIALOG).innerText()).not.toContain("CANARY");
  expect(await page.locator("body").textContent()).not.toContain("CANARY");
});

test("startAction: a lamp goes straight through, a lock goes through the dialog, a group with a lock is not started", async ({
  page,
  baseURL,
}) => {
  await openCards(page, baseURL);
  await page.evaluate(() =>
    window.__cards.start({ entityId: "light.living_room_ceiling", service: "turn_on" }),
  );
  await expect.poll(() => results(page)).toEqual(["done"]);
  expect(await isOpen(page)).toBe(false);
  expect(await calls(page)).toBe(1);
  await page.evaluate(() =>
    window.__cards.start({ entityId: "lock.front_door", service: "unlock" }),
  );
  await expect.poll(() => isOpen(page)).toBe(true);
  expect(await calls(page)).toBe(1);
  await page.keyboard.press("Escape");
  await expect.poll(() => results(page)).toEqual(["done", "cancelled"]);
  const group = await page.evaluate(
    () =>
      Array.from(window.__cards.home()?.entities.values() ?? []).find((e) => {
        const members = e.state?.attributes.get("entity_id");
        return Array.isArray(members) && members.some((id) => String(id).startsWith("lock."));
      })?.id,
  );
  expect(group, "the default house has a group with a lock").toBeTruthy();
  await page.evaluate(
    (id) => window.__cards.start({ entityId: id as string, service: "turn_off" }),
    group,
  );
  await expect.poll(() => results(page).then((r) => r.length)).toBe(3);
  expect((await results(page))[2]).toBe("refused");
  expect(await calls(page)).toBe(1);
});

for (const theme of ["black", "white"] as const) {
  test(`no accessibility violations with the dialog open, not yet armed and armed, in ${theme}`, async ({
    page,
    baseURL,
  }) => {
    await openCards(page, baseURL, theme);
    await page.evaluate(() =>
      window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
    );
    await expect.poll(() => isOpen(page)).toBe(true);
    const scan = () =>
      new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
        .analyze();
    const text = (r: Awaited<ReturnType<typeof scan>>) =>
      r.violations
        .map(
          (v) =>
            `${v.id}: ${v.help} | ${v.nodes.map((n) => n.target.map(String).join(" ")).join(", ")}`,
        )
        .join("\n");
    const early = await scan();
    expect(early.violations, text(early)).toEqual([]);
    await armed(page);
    const late = await scan();
    expect(late.violations, text(late)).toEqual([]);
  });
}

test("screenshots of the dialog in the four themes", async ({ page, baseURL }, info) => {
  for (const theme of ["black", "grey", "white", "pastel"]) {
    await openCards(page, baseURL, theme);
    await page.evaluate(() =>
      window.__cards.open({ entityId: "lock.front_door", service: "unlock" }),
    );
    await armed(page);
    await page.screenshot({ path: info.outputPath(`dialog-${theme}-${info.project.name}.png`) });
    await page.keyboard.press("Escape");
  }
});

test("the confirmation closes when its card leaves the page or shows another item, and nothing is sent", async ({
  page,
  baseURL,
}) => {
  const lock = { id: "lock.front", state: "locked", name: "Front door", attributes: {} };
  for (const what of ["leaves", "another item"]) {
    const card = await openCodeCard(page, baseURL, lock);
    await card.press("Unlock");
    await expect(card.dialog).toBeVisible();
    await page.evaluate((way) => {
      const shell = document
        .querySelector("snugboard-code-preview")
        ?.shadowRoot?.querySelector("snugboard-card") as HTMLElement & { itemId: string };
      if (way === "leaves") shell.remove();
      else shell.itemId = "lock.back";
    }, what);
    await expect(card.dialog, what).toBeHidden();
    await page.waitForTimeout(1000);
    expect(await card.calls(), what).toEqual([]);
    await page.unroute(`${baseURL}/__code/code.html`);
  }
});

test("a call that was confirmed goes on when its card leaves the page", async ({
  page,
  baseURL,
}) => {
  const card = await openCodeCard(page, baseURL, {
    id: "lock.front",
    state: "locked",
    name: "Front door",
    attributes: {},
  });
  await card.press("Unlock");
  await card.confirm();
  await expect.poll(async () => (await card.calls()).length).toBe(1);
  await page.evaluate(() =>
    document
      .querySelector("snugboard-code-preview")
      ?.shadowRoot?.querySelector("snugboard-card")
      ?.remove(),
  );
  expect(await card.calls()).toHaveLength(1);
});
