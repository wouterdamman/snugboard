export type HomeSourceErrorCode =
  /** The connection is not up. Nothing was sent and nothing is queued. */
  | "not_connected"
  | "unknown_entity"
  /** The entity is unavailable, so it cannot take an action. */
  | "unavailable"
  /** The action needs a matching, recent `DeliberateIntent`. */
  | "deliberate_required"
  /** Home Assistant refused the call, for example no permission. */
  | "rejected"
  /** The request itself is wrong, for example `start` after `end`. */
  | "invalid"
  | "aborted"
  /** Anything else. The message is for the log, not for the screen. */
  | "failed";

export class HomeSourceError extends Error {
  readonly code: HomeSourceErrorCode;
  constructor(code: HomeSourceErrorCode, message: string) {
    super(message);
    this.name = "HomeSourceError";
    this.code = code;
  }
}
