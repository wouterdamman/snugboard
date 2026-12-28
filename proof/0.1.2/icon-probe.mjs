import { chromium } from "playwright-core";
const a = JSON.parse(process.argv[2]);
const b = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await (await b.newContext()).newPage();
  const ext = [];
  p.on("request", r => { if (r.url().includes("mdi")) ext.push(new URL(r.url()).pathname); });
  await p.addInitScript(t => localStorage.setItem("hassTokens", t), a.tokens);
  await p.goto(a.url, { waitUntil: "load" });
  await p.waitForTimeout(15000);
  const r = await p.evaluate(async () => {
    const find = root => { for (const e of root.querySelectorAll("*")) { if (e.localName === "snugboard-panel") return e; if (e.shadowRoot) { const h = find(e.shadowRoot); if (h) return h; } } return null; };
    const panel = find(document); const out = { panel: !!panel, defined: !!customElements.get("ha-icon") };
    for (const n of ["mdi:lightbulb", "mdi:not-a-real-icon-name"]) {
      const i = document.createElement("ha-icon"); i.icon = n; panel.shadowRoot.append(i);
      await new Promise(f => setTimeout(f, 4000));
      const s = i.shadowRoot?.querySelector("ha-svg-icon"); const d = s?.shadowRoot?.querySelector("path");
      out[n] = { child: i.shadowRoot?.innerHTML.slice(0, 120), path: d?.getAttribute("d")?.slice(0, 20) ?? null };
    }
    return out;
  });
  console.log(JSON.stringify({ ...r, mdiRequests: ext }));
} finally { await b.close(); }
