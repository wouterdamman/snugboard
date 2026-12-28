// Tiny static server for the browser tests: the test page plus the built bundle.
// Binds to 127.0.0.1 only. Serves two folders and nothing else.

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const files = new Map([
  ["/", ["frontend/tests/browser/page.html", "text/html; charset=utf-8"]],
  [
    "/snugboard-panel.js",
    ["custom_components/snugboard/frontend/snugboard-panel.js", "text/javascript; charset=utf-8"],
  ],
]);
const port = Number(process.env.PORT ?? 4173);

createServer(async (req, res) => {
  const entry = files.get(new URL(req.url ?? "/", "http://localhost").pathname);
  if (!entry) {
    res.writeHead(404).end("not found");
    return;
  }
  try {
    const body = await readFile(root + entry[0]);
    res.writeHead(200, { "content-type": entry[1], "cache-control": "no-store" }).end(body);
  } catch {
    res.writeHead(500).end("missing file, run pnpm build first");
  }
}).listen(port, "127.0.0.1");
