// Tiny static server for the browser tests and the demo house: the test page, the demo page
// and the built bundles. Binds to 127.0.0.1 only. Serves a fixed list of files and nothing else.
// PORT comes from the environment (default 4173).

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const HTML = "text/html; charset=utf-8";
const JS = "text/javascript; charset=utf-8";
// [file, content type, strict policy]. The panel test page (/) comes without the policy on
// purpose: Home Assistant sends none (fact F2), so that is the honest test of the panel, and a
// policy there would hide outside requests from the guard in fixtures.ts.
const files = new Map([
  ["/", ["frontend/tests/browser/page.html", HTML, false]],
  ["/snugboard-panel.js", ["custom_components/snugboard/frontend/snugboard-panel.js", JS, false]],
  ["/demo.html", ["frontend/demo/index.html", HTML, true]],
  ["/demo.js", ["dist/demo/demo.js", JS, true]],
  // The pictures of the camera and the media player of the demo house: our own drawings, at the
  // addresses that the cards ask.
  ["/local/demo/cover.svg", ["frontend/demo/album.svg", "image/svg+xml", true]],
  ["/api/camera_proxy/camera.garden", ["frontend/demo/garden.svg", "image/svg+xml", true]],
]);

// Strict policy (finding 17): nothing from outside, no inline script, no framing. Inline style
// is allowed because the demo page writes one <style> element; script is never inline.
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

// The demo's other files, fetched on demand (see scripts/build.mjs): chunk-<hash>.js, where the hash
// is eight capital letters and digits. Only this exact shape is served, so no path of the
// working tree can be asked for through it.
export const CHUNK = /^\/chunk-[A-Z0-9]{8}\.js$/;

export const DEFAULT_PORT = 4173;
export function portFrom(env) {
  const port = Number(env.PORT ?? DEFAULT_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a whole number from 1 to 65535, got "${env.PORT}"`);
  }
  return port;
}

/**
 * Serves the fixed files above, or, with `demo` (from demo-pr.mjs), only the demo page from the
 * given bytes: then nothing of the working tree is reachable. Same policy in both cases.
 */
export function startServer(port, demo) {
  const fromMemory =
    demo &&
    new Map([["/demo.html", demo.html], ["/demo.js", demo.js], ...(demo.chunks ?? new Map())]);
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url ?? "/", "http://localhost");
    const entry =
      fromMemory && !fromMemory.has(pathname)
        ? undefined
        : (files.get(pathname) ??
          (CHUNK.test(pathname) ? [`dist/demo${pathname}`, JS, true] : undefined));
    const headers = {
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
    };
    if (!entry || entry[2]) headers["content-security-policy"] = CSP;
    if (!entry) {
      res.writeHead(404, headers).end("not found");
      return;
    }
    try {
      const body = fromMemory ? fromMemory.get(pathname) : await readFile(root + entry[0]);
      res.writeHead(200, { ...headers, "content-type": entry[1] }).end(body);
    } catch {
      res.writeHead(500, headers).end("missing file, run pnpm build first");
    }
  });
  server.listen(port, "127.0.0.1");
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) startServer(portFrom(process.env));
