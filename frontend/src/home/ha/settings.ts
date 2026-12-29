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

/** The request for the time of Home Assistant (`GET /api/`) is given up after this time, and an answer that took longer says too little. */
export const TIME_TIMEOUT_MS = 5_000;

/** The time of Home Assistant is asked again after this long, while the page is visible. */
export const TIME_REFRESH_MS = 3_600_000;

/** The clock of the tablet and its monotonic clock may differ by this much before it counts as a jump. */
export const TIME_JUMP_MS = 2_000;

/** A `Date` header before this or after `TIME_LATEST` is not a time of Home Assistant. */
export const TIME_EARLIEST = Date.UTC(2024, 0, 1);
export const TIME_LATEST = Date.UTC(2100, 0, 1);

/** A `Date` header earlier than the newest state (see `newestMoment`) by more than this is not believed. */
export const TIME_STATES_MARGIN_MS = 60_000;
/** A `Date` header later than the newest state by more than this is not believed either. */
export const TIME_STATES_QUIET_MS = 7 * 86_400_000;

/** Without a time, the next request waits twice as long each time (60 s, 120 s, ...) up to this. */
export const TIME_RETRY_MAX_MS = 3_600_000;
