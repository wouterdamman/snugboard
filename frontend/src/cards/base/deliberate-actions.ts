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
  // What can do anything, and asks until an administrator says that it need not (contract 3.3a).
  "script.turn_on",
  "script.turn_off",
  "scene.turn_on",
  "button.press",
  "input_button.press",
  "automation.turn_on",
  "automation.turn_off",
  // Something harmless by its kind that an administrator put on the list (contract 2.5b).
  "turn_on",
  "turn_off",
  "other",
] as const;

/** For these only the actions above exist: another one could do what nobody was asked. A group has none. */
const STRICT: readonly string[] = [
  "lock",
  "alarm_control_panel",
  "cover",
  "valve",
  "siren",
  "group",
  "script",
  "scene",
  "button",
  "input_button",
  "automation",
];

export type DeliberateActionKey = (typeof DELIBERATE_ACTION_KEYS)[number];

const KEYS: ReadonlySet<string> = new Set(DELIBERATE_ACTION_KEYS);

/** The key of a domain and a service, or null when the dialog cannot confirm that action. */
export function deliberateActionKey(domain: string, service: string): DeliberateActionKey | null {
  const key = `${domain}.${service}`;
  if (KEYS.has(key)) return key as DeliberateActionKey;
  if (STRICT.includes(domain)) return null;
  // floor-ok: other is the name of our own words
  return service === "turn_on" || service === "turn_off" ? service : "other";
}
