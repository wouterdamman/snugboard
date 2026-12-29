// The slowed-down browser of the speed test: what we call a cheap wall tablet on weak Wi-Fi.
// PROJECT.md section 5.4 explains the choice. It is a placeholder, Wouter decides. Change it here
// and there together.
import type { CDPSession, Page } from "@playwright/test";

export const SPEED_PROFILE = {
  /** Every script takes this many times as long. */
  cpuSlowdown: 4,
  /** Fast 3G: 1.6 Mbit/s down, 750 kbit/s up and 150 ms per request. */
  downloadBytesPerSecond: (1.6 * 1024 * 1024) / 8,
  uploadBytesPerSecond: (750 * 1024) / 8,
  latencyMs: 150,
} as const;

/** The speed budget of PROJECT.md section 5.4. */
export const SPEED_BUDGET = { usableMs: 2000, reactionMs: 100 } as const;

export async function slowDown(page: Page): Promise<CDPSession> {
  const session = await page.context().newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.setCacheDisabled", { cacheDisabled: true });
  await session.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: SPEED_PROFILE.latencyMs,
    downloadThroughput: SPEED_PROFILE.downloadBytesPerSecond,
    uploadThroughput: SPEED_PROFILE.uploadBytesPerSecond,
  });
  await session.send("Emulation.setCPUThrottlingRate", { rate: SPEED_PROFILE.cpuSlowdown });
  return session;
}
