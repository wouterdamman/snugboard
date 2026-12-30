import assert from "node:assert/strict";
import { test } from "node:test";
import {
  keepOwnLook,
  readOwnLook,
  readScreenChoice,
  SCREEN_KEY,
  watchScreenChoice,
  writeScreenChoice,
} from "../../../src/layout/device-store.ts";
import { withBrowser } from "./support.ts";

test("the key is exactly snugboard.screen, and nothing else is ever touched", () => {
  assert.equal(SCREEN_KEY, "snugboard.screen");
  withBrowser((storage, win) => {
    writeScreenChoice("tablet");
    readScreenChoice();
    const stop = watchScreenChoice(() => undefined);
    win.fire("storage", { key: SCREEN_KEY });
    stop();
    assert.deepEqual([...new Set(storage.keysUsed)], ["snugboard.screen"]);
  });
});

test("a kept choice is read back", () => {
  withBrowser((storage) => {
    assert.equal(readScreenChoice(), "auto");
    assert.equal(writeScreenChoice("desktop"), true);
    assert.equal(storage.data.get("snugboard.screen"), "desktop");
    assert.equal(readScreenChoice(), "desktop");
  });
});

test("hostile content in the storage is auto", () => {
  withBrowser((storage) => {
    for (const value of [
      "<script>alert(1)</script>",
      "Desktop",
      "__proto__",
      "x".repeat(1e6),
      "",
    ]) {
      storage.data.set("snugboard.screen", value);
      assert.equal(readScreenChoice(), "auto");
    }
  });
});

test("blocked storage reads auto and refuses a write without throwing", () => {
  withBrowser((storage) => {
    storage.mode = "blocked";
    assert.equal(readScreenChoice(), "auto");
    assert.equal(writeScreenChoice("phone"), false);
  });
});

test("full storage refuses a write without throwing and keeps the old value", () => {
  withBrowser((storage) => {
    writeScreenChoice("tablet");
    storage.mode = "full";
    assert.equal(writeScreenChoice("phone"), false);
    storage.mode = "ok";
    assert.equal(readScreenChoice(), "tablet");
  });
});

test("another tab: the listener hears the screen key and a cleared storage, nothing else", () => {
  withBrowser((storage, win) => {
    const heard: string[] = [];
    const stop = watchScreenChoice((choice) => heard.push(choice));
    storage.data.set("snugboard.screen", "phone");
    win.fire("storage", { key: "snugboard.screen" });
    win.fire("storage", { key: "something.else" });
    storage.data.clear();
    win.fire("storage", { key: null });
    assert.deepEqual(heard, ["phone", "auto"]);
    stop();
    assert.equal(win.count("storage"), 0);
    win.fire("storage", { key: "snugboard.screen" });
    assert.equal(heard.length, 2);
  });
});

const LOOK = { theme: "grey", accent: "#4fb3e8", text_scale: 150, reduce_motion: true };

test("the look of a person is read back for that person only, and only the look", () => {
  withBrowser((storage) => {
    assert.equal(readOwnLook("anna"), undefined);
    keepOwnLook("anna", { ...LOOK, rooms: { hall: { name: "Entry" } }, rooms_order: ["hall"] });
    assert.deepEqual([...new Set(storage.keysUsed)], ["snugboard.look"]);
    assert.ok(!storage.data.get("snugboard.look")?.includes("hall"));
    assert.deepEqual(readOwnLook("anna"), LOOK);
    for (const other of ["bert", "", undefined, null, 1])
      assert.equal(readOwnLook(other), undefined);
  });
});

test("without a look of their own, or without a person, nothing stays, also not of somebody else", () => {
  withBrowser((storage) => {
    for (const [user, layer] of [
      ["anna", {}],
      ["bert", { rooms_order: ["hall"] }],
      [undefined, LOOK],
    ] as const) {
      keepOwnLook("anna", LOOK);
      keepOwnLook(user, layer);
      assert.equal(storage.data.has("snugboard.look"), false);
    }
  });
});

test("a hostile look in the storage gives known keys or nothing, and never throws", () => {
  withBrowser((storage) => {
    const inside = '{"theme":{"rooms":1},"rooms":{"a":{"hidden":true}},"__proto__":{"theme":"x"}}';
    storage.data.set("snugboard.look", JSON.stringify(["anna", inside]));
    assert.deepEqual(readOwnLook("anna"), { theme: {} });
    for (const text of [
      "",
      "x",
      "null",
      "5",
      "[]",
      "{}",
      '["anna"]',
      '["anna",5]',
      '["anna","x"]',
    ]) {
      storage.data.set("snugboard.look", text);
      const found = readOwnLook("anna");
      assert.ok(found === undefined || typeof found !== "object", text);
    }
  });
});

test("blocked or full storage remembers nothing and says nothing", () => {
  withBrowser((storage) => {
    for (const mode of ["blocked", "full"] as const) {
      storage.mode = mode;
      keepOwnLook("anna", LOOK);
      keepOwnLook("anna", {});
      storage.mode = "ok";
      assert.equal(readOwnLook("anna"), undefined);
    }
  });
});
