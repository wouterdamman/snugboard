// A stand-in for the Snugboard panel, served from the path of the real bundle. It has what the
// driver uses: a shadow root with an element that has `data-freshness`, and a `source` with subscribe, call and
// history. A test changes it through the fake server (/fake/state).
class FakePanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.main = document.createElement("main");
    this.main.setAttribute("data-freshness", "loading");
    this.shadowRoot.append(this.main);
    this.entities = new Map();
    this.revision = 0;
    this.freshness = "loading";
    this.source = {
      serverNow: () => 1_800_000_000_000,
      subscribe: (listener) => {
        queueMicrotask(() => listener(this.snapshot()));
        return () => {};
      },
      call: async (action) => {
        if (action.entityId.startsWith("lock.") && !action.deliberate) {
          throw Object.assign(new Error("this action needs a deliberate step"), {
            name: "HomeSourceError",
            code: "deliberate_required",
          });
        }
        await fetch("/fake/call", { method: "POST", body: JSON.stringify(action) });
      },
      history: async (request) => request.shape === "numeric" ? ({
        shape: "numeric",
        entityId: request.entityId,
        start: request.start,
        end: request.end,
        unit: "°C",
        // The number of buckets that was asked for is echoed in the count of the first one.
        buckets: [{ from: request.start, to: request.end, mean: 20, min: 19, max: 21, count: request.buckets ?? 1 }],
      }) : ({
        shape: request.shape,
        entityId: request.entityId,
        start: request.start,
        end: request.end,
        spans: [
          { from: request.start, to: request.end - 1000, value: "off", availability: "available" },
          { from: request.end - 1000, to: request.end, value: "on", availability: "available" },
        ],
      }),
    };
  }

  snapshot() {
    this.revision += 1;
    const entities = new Map();
    for (const [id, value] of this.entities) {
      entities.set(id, {
        id,
        domain: id.split(".")[0],
        registered: true,
        state: { value, availability: "available", attributes: new Map([["entity_id", ["a.b"]]]) },
      });
    }
    return {
      revision: this.revision,
      connection: "connected",
      freshness: this.freshness,
      staleSince: null,
      entities,
    };
  }
}
customElements.define("snugboard-panel", FakePanel);

let panel = document.querySelector("snugboard-panel");
let handled = 0;
(async function poll() {
  const state = await (await fetch("/fake/state")).json();
  panel.entities = new Map(Object.entries(state.entities));
  if (state.freshness !== panel.freshness) {
    panel.freshness = state.freshness;
    panel.main.setAttribute("data-freshness", state.freshness);
  }
  for (const action of state.actions) {
    if (action.n <= handled) continue;
    handled = action.n;
    if (action.kind === "bundleOutside") fetch("http://203.0.113.9/ours").catch(() => {});
    if (action.kind === "bundleConsoleError") {
      console.error(`leak ${JSON.parse(localStorage.getItem("hassTokens")).access_token}`);
    }
    if (action.kind === "bundlePageError") setTimeout(() => { throw new Error("fake boom"); });
    if (action.kind === "reload") location.reload();
    // As a panel that was taken off the page.
    if (action.kind === "unplug") panel.source = undefined;
    if (action.kind === "replace") {
      // What Home Assistant does when the panel is not registered yet after a restart: the element
      // goes, and a new one comes a little later, without a reload.
      panel.remove();
      await new Promise((resolve) => setTimeout(resolve, 400));
      panel = document.createElement("snugboard-panel");
      document.body.append(panel);
    }
  }
  setTimeout(poll, 50);
})();
