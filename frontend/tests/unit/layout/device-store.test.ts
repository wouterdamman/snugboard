import assert from "node:assert/strict";
import { test } from "node:test";
import {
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
