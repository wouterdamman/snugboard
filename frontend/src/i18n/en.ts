// The English words. One typed object: a key that is missing or extra does not compile.
import { enCards } from "./en-cards.ts";
import type { Messages } from "./messages.ts";

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export const en: Messages = {
  tile: {
    on: (count) => `${count} on`,
    off: "Off",
    attention: "Open",
    checkSensor: "Check sensor",
    alarm: "Alarm",
    unavailable: "Unavailable",
    loading: "Loading",
    empty: "Empty",
    stale: "Old data",
    offline: "Offline",
    unnamed: "Room",
    failed: "Could not switch",
    failedSome: (failed, total) => `${failed} of ${total} failed`,
    failedSomeLong: (failed, total) => `${failed} of ${total} lights did not switch`,
    noAnswer: "No answer",
    noAnswerLong: (unknown, total) =>
      `No answer from ${unknown} of ${total} lights, they may have switched`,
    lightsUnavailable: (count) => `${count} unavailable`,
    lightsUnavailableLong: (count) =>
      count === 1 ? "1 light is unavailable" : `${count} lights are unavailable`,
    noLights: (room) => `The lights in ${room} are unavailable`,
    switching: "Switching",
    noTemperature: "No temperature",
    humidity: "Humidity",
    lightsOff: (room) => `Turn off the lights in ${room}`,
    lightsOn: (room) => `Turn on the lights in ${room}`,
  },
  notice: {
    loading: "Loading",
    offline: "Offline",
    stale: "Old data",
    silent: "Not reporting",
    empty: "Empty",
  },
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
  },
  dialog: {
    cancel: "Cancel",
    note: "This extra step only prevents a wrong tap.",
    position: (percent) => `Position: ${percent}`,
    tilt: (percent) => `Tilt: ${percent}`,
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
  },
  cards: enCards,
};
