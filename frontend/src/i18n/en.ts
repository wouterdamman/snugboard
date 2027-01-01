// The English words. One typed object: a key that is missing or extra does not compile.
import { enCards } from "./en-cards.ts";
import { enFirst } from "./en-first.ts";
import { enPages } from "./en-pages.ts";
import type { Messages } from "./messages.ts";

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export const en: Messages = {
  ...enFirst,
  kind: {
    light: "Light",
    light_group: "Group of lights",
    switch: "Switch",
    cover: "Cover",
    garage_door: "Garage door",
    gate: "Gate",
    door: "Door",
    window: "Window",
    motion: "Motion sensor",
    temperature: "Temperature sensor",
    humidity: "Humidity sensor",
    climate: "Thermostat",
    media: "Media player",
    camera: "Camera",
    lock: "Lock",
    alarm_panel: "Alarm panel",
    fan: "Fan",
    vacuum: "Vacuum",
    battery: "Battery",
    smoke: "Smoke detector",
    co: "CO detector",
    gas: "Gas detector",
    heat: "Heat detector",
    water_leak: "Leak sensor",
    valve: "Valve",
    siren: "Siren",
    control: "Control",
    other: "Device",
  },
  actions: {
    "lock.lock": "Lock",
    "lock.unlock": "Unlock",
    "lock.open": "Open the latch",
    "alarm_control_panel.alarm_arm_home": "Arm, home",
    "alarm_control_panel.alarm_arm_away": "Arm, away",
    "alarm_control_panel.alarm_arm_night": "Arm, night",
    "alarm_control_panel.alarm_arm_vacation": "Arm, vacation",
    "alarm_control_panel.alarm_arm_custom_bypass": "Arm, with exceptions",
    "alarm_control_panel.alarm_disarm": "Disarm",
    "cover.open_cover": "Open",
    "cover.close_cover": "Close",
    "cover.stop_cover": "Stop",
    "cover.set_cover_position": "Move to a position",
    "cover.open_cover_tilt": "Open the slats",
    "cover.close_cover_tilt": "Close the slats",
    "cover.set_cover_tilt_position": "Tilt the slats",
    "valve.open_valve": "Open",
    "valve.close_valve": "Close",
    "siren.turn_on": "Sound the siren",
    "siren.turn_off": "Silence the siren",
    "script.turn_on": "Run the script",
    "script.turn_off": "Stop the script",
    "scene.turn_on": "Activate the scene",
    "button.press": "Press the button",
    "input_button.press": "Press the button",
    "automation.turn_on": "Turn the automation on",
    "automation.turn_off": "Turn the automation off",
    turn_on: "Turn on",
    turn_off: "Turn off",
    other: "Change",
  },
  dialog: {
    cancel: "Cancel",
    nameThere: (name) => `In Home Assistant: ${name}`,
    note: "This extra step only prevents a wrong tap.",
    position: (percent) => `Position: ${percent}`,
    tilt: (percent) => `Tilt: ${percent}`,
    setTo: (value) => `Set to: ${value}`,
  },
  relative: {
    now: "just now",
    minutes: (count, future) =>
      future
        ? `in ${plural(count, "minute", "minutes")}`
        : `${plural(count, "minute", "minutes")} ago`,
    hours: (count, future) =>
      future ? `in ${plural(count, "hour", "hours")}` : `${plural(count, "hour", "hours")} ago`,
    days: (count, future) =>
      future ? `in ${plural(count, "day", "days")}` : `${plural(count, "day", "days")} ago`,
    spanMinutes: (count) => plural(count, "minute", "minutes"),
    spanHours: (count) => plural(count, "hour", "hours"),
    spanDays: (count) => plural(count, "day", "days"),
  },
  cards: enCards,
  pages: enPages,
};
