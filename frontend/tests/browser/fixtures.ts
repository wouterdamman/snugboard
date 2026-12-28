// Browser test fixtures. Every test runs with an automatic guard: the Snugboard product must make
// no outside calls (no CDN, no telemetry). Requests that leave the test server's origin are
// aborted, recorded, and fail the test, unless the test calls allowOutsideRequests().
import { test as base, expect, type TestInfo } from "@playwright/test";

export type OutsideRequest = { url: string; type: string };

// data:, blob: and about: never leave the machine, so they are not outside calls.
const LOCAL_PROTOCOLS = new Set(["data:", "blob:", "about:"]);

const allowed = new WeakSet<TestInfo>();

// Only for the self-test of this guard: lets one test make outside requests on purpose.
export function allowOutsideRequests(): void {
  allowed.add(test.info());
}

function parse(url: string): URL | undefined {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
}

export const test = base.extend<{ outsideRequests: OutsideRequest[] }>({
  outsideRequests: [
    async ({ context, baseURL }, use, testInfo) => {
      if (!baseURL) throw new Error("outside-calls guard: baseURL is not set");
      const baseOrigin = new URL(baseURL).origin;
      const outside: OutsideRequest[] = [];

      await context.route("**/*", (route, request) => {
        const url = request.url();
        const parsed = parse(url);
        if (LOCAL_PROTOCOLS.has(parsed?.protocol ?? "") || parsed?.origin === baseOrigin) {
          return route.fallback();
        }
        outside.push({ url, type: request.resourceType() });
        return route.abort("blockedbyclient");
      });

      // A WebSocket to the test server goes through. Any other one is recorded and closed.
      await context.routeWebSocket(/.*/, (socket) => {
        if (parse(socket.url())?.host === new URL(baseURL).host) {
          socket.connectToServer();
          return;
        }
        outside.push({ url: socket.url(), type: "websocket" });
        socket.close();
      });

      await use(outside);

      if (outside.length > 0 && !allowed.has(testInfo)) {
        const list = outside.map((request) => `  - [${request.type}] ${request.url}`).join("\n");
        throw new Error(
          `The product made ${outside.length} outside request(s), which are not allowed:\n${list}`,
        );
      }
    },
    { auto: true },
  ],
});

export { expect };
