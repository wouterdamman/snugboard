// The one place that sends a WebSocket message to Home Assistant (threat model T10). Code with any
// route to `callWS` could send `auth/long_lived_access_token` and receive a fresh token without
// touching the login, so the type of every message must be on this list or nothing is sent.
import type { Hass, WsMessage } from "../../types.ts";
import { HomeSourceError } from "../errors.ts";

/** The WebSocket message types the source may send. Add one only with a reason in the contract. */
export const ALLOWED_WS_TYPES = [
  "ping",
  "history/history_during_period",
  // Contract 3.3d, section 1. All three only read.
  "energy/get_prefs",
  "recorder/statistic_during_period",
  "recorder/statistics_during_period",
  "snugboard/settings/get",
  "snugboard/settings/save_house",
  "snugboard/settings/save_user",
  // Contract 2.5b. The integration lets only an administrator through.
  "snugboard/settings/save_safety",
  // Contract 2.7b. Both store nothing.
  "snugboard/settings/export",
  "snugboard/settings/import",
] as const;

export function sendWs(hass: Hass, message: WsMessage): Promise<unknown> {
  // Read once: a getter could answer differently the second time.
  const type: unknown = message.type;
  if (typeof type !== "string" || !(ALLOWED_WS_TYPES as readonly string[]).includes(type)) {
    const shown = typeof type === "string" ? type.slice(0, 64) : typeof type;
    throw new HomeSourceError("invalid", `message type not allowed: ${shown}`);
  }
  const callWS = hass.callWS;
  if (typeof callWS !== "function") throw new HomeSourceError("failed", "no callWS");
  // The type is set last, so that a type read from a hostile object is the type that was checked.
  return callWS.call(hass, { ...message, type });
}
