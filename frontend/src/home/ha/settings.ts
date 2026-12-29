// The starting values of the real source, in one place (contract 1.2, section 1).

/** The active check (threat model T14) sends a ping this often while the page is visible. */
export const PING_INTERVAL_MS = 30_000;

/** No answer to a ping within this time makes the data stale until a later check succeeds. */
export const PING_TIMEOUT_MS = 5_000;

/**
 * Without an answer to a ping for longer than this, the data is stale until the next answer: the
 * page was hidden or the device slept. A healthy page never gets here.
 */
export const PROOF_MAX_AGE_MS = PING_INTERVAL_MS + PING_TIMEOUT_MS;

/** A service call without an answer after this time is `no_answer`: it may have been carried out. */
export const CALL_TIMEOUT_MS = 15_000;

/** A history request without an answer after this time is `no_answer`. */
export const HISTORY_TIMEOUT_MS = 15_000;

/** Home Assistant cuts a state at 255 characters. A longer one is not a state. */
export const MAX_STATE_LENGTH = 255;

/** The longest id of a device, an area or a floor. */
export const MAX_REGISTRY_ID_LENGTH = 255;

/** Numeric history: the number of buckets when none is asked, and the limits. */
export const DEFAULT_BUCKETS = 24;
export const MAX_BUCKETS = 500;
