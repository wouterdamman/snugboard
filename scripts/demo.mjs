// pnpm demo: builds, then serves the demo house on 127.0.0.1 and prints the address.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { portFrom, startServer } from "./serve.mjs";

const build = spawnSync(process.execPath, [fileURLToPath(new URL("build.mjs", import.meta.url))], {
  stdio: "inherit",
});
if (build.status !== 0) process.exit(build.status ?? 1);

const port = portFrom(process.env);
startServer(port);
console.log(`Snugboard demo house: http://127.0.0.1:${port}/demo.html`);
console.log(
  "Options: ?house=default|small|empty|huge|hostile  &network=...  &theme=...  &lang=...",
);
console.log("Stop with Ctrl+C.");
