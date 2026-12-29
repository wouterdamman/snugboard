import assert from "node:assert/strict";
import { test } from "node:test";
import { ScreenController } from "../../../src/layout/screen-controller.ts";
import { withBrowser } from "./support.ts";

class FakeHost {
  width = 390;
  updates = 0;
  controller: ScreenController | undefined;
  requestUpdate(): void {
    this.updates += 1;
  }
  addController(controller: ScreenController): void {
    this.controller = controller;
  }
  getBoundingClientRect() {
    return { width: this.width };
  }
}

type Observer = { callback: () => void; target: unknown; stopped: boolean };

function fakeResizeObserver(): Observer[] {
  const made: Observer[] = [];
  class FakeObserver {
    private readonly entry: Observer;
    constructor(callback: () => void) {
      this.entry = { callback, target: null, stopped: false };
      made.push(this.entry);
    }
    observe(target: unknown): void {
      this.entry.target = target;
    }
    disconnect(): void {
      this.entry.stopped = true;
    }
  }
  Object.defineProperty(globalThis, "ResizeObserver", { value: FakeObserver, configurable: true });
  return made;
}

function make(width: number, persist = true) {
  const host = new FakeHost();
  host.width = width;
  const controller = new ScreenController(host as never, { persist });
  return { host, controller };
}

test("it measures at once and follows the width of the host with ResizeObserver", () => {
  withBrowser(() => {
    const observers = fakeResizeObserver();
    const { host, controller } = make(390);
    controller.hostConnected();
    assert.equal(controller.screen, "phone");
    assert.equal(observers.length, 1);
    assert.equal(observers[0]?.target, host);
    host.width = 900;
    observers[0]?.callback();
    assert.equal(controller.screen, "tablet");
    host.width = 1440;
    observers[0]?.callback();
    assert.equal(controller.screen, "desktop");
    assert.ok(host.updates >= 2);
    controller.hostDisconnected();
    assert.equal(observers[0]?.stopped, true);
  });
});

test("without ResizeObserver the window's resize event does it", () => {
  withBrowser((_storage, win) => {
    Reflect.deleteProperty(globalThis, "ResizeObserver");
    const { host, controller } = make(1440);
    controller.hostConnected();
    assert.equal(controller.screen, "desktop");
    assert.equal(win.count("resize"), 1);
    host.width = 500;
    win.fire("resize");
    assert.equal(controller.screen, "phone");
    controller.hostDisconnected();
    assert.equal(win.count("resize"), 0);
  });
});

test("a hidden host (width 0) keeps what it knew", () => {
  withBrowser(() => {
    const observers = fakeResizeObserver();
    const { host, controller } = make(1440);
    controller.hostConnected();
    host.width = 0;
    observers[0]?.callback();
    assert.equal(controller.screen, "desktop");
  });
});

test("a width that jumps around a border does not flip the type", () => {
  withBrowser(() => {
    const observers = fakeResizeObserver();
    const { host, controller } = make(610);
    controller.hostConnected();
    assert.equal(controller.screen, "tablet");
    const before = host.updates;
    for (let i = 0; i < 50; i += 1) {
      host.width = i % 2 === 0 ? 590 : 610;
      observers[0]?.callback();
    }
    assert.equal(controller.screen, "tablet");
    assert.equal(host.updates, before);
  });
});

test("a choice other than auto wins over the width and is kept under one key", () => {
  withBrowser((storage) => {
    fakeResizeObserver();
    const { controller } = make(390);
    controller.hostConnected();
    controller.setChoice("desktop");
    assert.equal(controller.choice, "desktop");
    assert.equal(controller.screen, "desktop");
    assert.equal(storage.data.get("snugboard.screen"), "desktop");
    controller.setChoice("auto");
    assert.equal(controller.screen, "phone");
    assert.deepEqual([...new Set(storage.keysUsed)], ["snugboard.screen"]);
  });
});

test("a kept choice is used when the host connects, and hostile content is auto", () => {
  withBrowser((storage) => {
    fakeResizeObserver();
    storage.data.set("snugboard.screen", "tablet");
    const first = make(390);
    first.controller.hostConnected();
    assert.equal(first.controller.screen, "tablet");
    storage.data.set("snugboard.screen", "<b>desktop</b>");
    const second = make(390);
    second.controller.hostConnected();
    assert.equal(second.controller.choice, "auto");
    assert.equal(second.controller.screen, "phone");
  });
});

test("blocked or full storage: the choice works until the page closes", () => {
  for (const mode of ["blocked", "full"] as const) {
    withBrowser((storage) => {
      fakeResizeObserver();
      storage.mode = mode;
      const { controller } = make(390);
      controller.hostConnected();
      controller.setChoice("tablet");
      assert.equal(controller.screen, "tablet");
    });
  }
});

test("another tab changes the choice and this one follows", () => {
  withBrowser((storage, win) => {
    fakeResizeObserver();
    const { host, controller } = make(390);
    controller.hostConnected();
    const before = host.updates;
    storage.data.set("snugboard.screen", "desktop");
    win.fire("storage", { key: "snugboard.screen" });
    assert.equal(controller.screen, "desktop");
    assert.ok(host.updates > before);
    controller.hostDisconnected();
    assert.equal(win.count("storage"), 0);
  });
});

test("without persistence nothing is read, written or watched", () => {
  withBrowser((storage, win) => {
    fakeResizeObserver();
    storage.data.set("snugboard.screen", "desktop");
    const { controller } = make(390, false);
    controller.hostConnected();
    assert.equal(controller.choice, "auto");
    controller.setChoice("tablet");
    assert.equal(controller.screen, "tablet");
    assert.equal(storage.data.get("snugboard.screen"), "desktop");
    assert.equal(storage.keysUsed.length, 0);
    assert.equal(win.count("storage"), 0);
  });
});

test("setChoice with something that is not a choice is auto", () => {
  withBrowser(() => {
    fakeResizeObserver();
    const { controller } = make(390, false);
    controller.hostConnected();
    controller.setChoice("tablet");
    controller.setChoice("<img>" as never);
    assert.equal(controller.choice, "auto");
  });
});
