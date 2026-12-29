// The actions that the deliberate dialog can confirm (contract 1.3, section 4.1). One list, and
// the words of every entry are typed per language, so an action without a translation does not
// compile. `alarm_trigger` is never in it, and neither is any `toggle`: a person confirms
// "close", and a toggle could open.

export const DELIBERATE_ACTION_KEYS = [
  "lock.lock",
  "lock.unlock",
  "lock.open",
  "alarm_control_panel.alarm_arm_home",
  "alarm_control_panel.alarm_arm_away",
  "alarm_control_panel.alarm_arm_night",
  "alarm_control_panel.alarm_arm_vacation",
  "alarm_control_panel.alarm_arm_custom_bypass",
  "alarm_control_panel.alarm_disarm",
  "cover.open_cover",
  "cover.close_cover",
  "cover.stop_cover",
  "cover.set_cover_position",
  "cover.open_cover_tilt",
  "cover.close_cover_tilt",
  "cover.set_cover_tilt_position",
  "valve.open_valve",
  "valve.close_valve",
  "siren.turn_on",
  "siren.turn_off",
] as const;

export type DeliberateActionKey = (typeof DELIBERATE_ACTION_KEYS)[number];

const KEYS: ReadonlySet<string> = new Set(DELIBERATE_ACTION_KEYS);

/** The key of a domain and a service, or null when the dialog cannot confirm that action. */
export function deliberateActionKey(domain: string, service: string): DeliberateActionKey | null {
  const key = `${domain}.${service}`;
  return KEYS.has(key) ? (key as DeliberateActionKey) : null;
}
