// The numbers of the four demo networks. The table in types.ts is the spec; this
// file is the same numbers in code. Times are in milliseconds on the demo clock.
import type { DemoNetwork } from "./types.ts";

export interface NetworkProfile {
  /** False for a network that never connects. */
  readonly online: boolean;
  /** Time until the first data arrives. Null when it never arrives. */
  readonly loadMs: number | null;
  /** Time an action takes before its state change becomes visible. 0 answers at once. */
  readonly actionMs: number;
  /** Time a history request takes. 0 answers at once. */
  readonly historyMs: number;
  /** Live time before the first drop. Null when the connection never drops. */
  readonly dropAfterMs: number | null;
  /** Time the connection stays down in a scheduled drop. */
  readonly downMs: number;
  /** Live time after each restore, before the next scheduled drop. */
  readonly upMs: number;
}

const PROFILES: Readonly<Record<DemoNetwork, NetworkProfile>> = {
  // Connected and answering at once. The first refresh still runs on a 0 ms timer.
  normal: {
    online: true,
    loadMs: 0,
    actionMs: 0,
    historyMs: 0,
    dropAfterMs: null,
    downMs: 0,
    upMs: 0,
  },
  slow: {
    online: true,
    loadMs: 3_000,
    actionMs: 1_500,
    historyMs: 2_000,
    dropAfterMs: null,
    downMs: 0,
    upMs: 0,
  },
  offline: {
    online: false,
    loadMs: null,
    actionMs: 0,
    historyMs: 0,
    dropAfterMs: null,
    downMs: 0,
    upMs: 0,
  },
  // Live at once, drops 8 s after the first live data, is down 5 s, then live 20 s, and so on.
  dropping: {
    online: true,
    loadMs: 0,
    actionMs: 0,
    historyMs: 0,
    dropAfterMs: 8_000,
    downMs: 5_000,
    upMs: 20_000,
  },
};

/** The numbers of one network. The source reads them; nothing else does. */
export function networkProfile(network: DemoNetwork): NetworkProfile {
  return PROFILES[network];
}
