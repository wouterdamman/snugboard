// A stand-in for the browser's storage and window, for the node tests of the layout.
type Listener = (event: { key: string | null }) => void;

export class FakeStorage {
  readonly data = new Map<string, string>();
  mode: "ok" | "blocked" | "full" = "ok";
  readonly keysUsed: string[] = [];

  getItem(key: string): string | null {
    this.keysUsed.push(key);
    if (this.mode === "blocked") throw new Error("SecurityError");
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.keysUsed.push(key);
    if (this.mode !== "ok") throw new Error("QuotaExceededError");
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.keysUsed.push(key);
    if (this.mode === "blocked") throw new Error("SecurityError");
    this.data.delete(key);
  }
}

export class FakeWindow {
  readonly listeners = new Map<string, Set<Listener>>();

  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }

  count(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }

  fire(type: string, event: { key: string | null } = { key: null }): void {
    for (const listener of Array.from(this.listeners.get(type) ?? [])) listener(event);
  }
}

/** Puts the stand-ins in place for one test and removes them afterwards. */
export function withBrowser(run: (storage: FakeStorage, win: FakeWindow) => void): void {
  const globals = globalThis as Record<string, unknown>;
  const saved = {
    localStorage: globals.localStorage,
    window: globals.window,
    ResizeObserver: globals.ResizeObserver,
  };
  const storage = new FakeStorage();
  const win = new FakeWindow();
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  Object.defineProperty(globalThis, "window", { value: win, configurable: true });
  try {
    run(storage, win);
  } finally {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, { value, configurable: true });
    }
  }
}
