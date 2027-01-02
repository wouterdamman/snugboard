// The Dutch words. One typed object: a key that is missing or extra does not compile.

import type { Messages } from "./messages.ts";
import { nlCards } from "./nl-cards.ts";
import { nlFirst } from "./nl-first.ts";
import { nlPages } from "./nl-pages.ts";

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export const nl: Messages = {
  ...nlFirst,
  kind: {
    light: "Lamp",
    light_group: "Groep lampen",
    switch: "Schakelaar",
    cover: "Afdekking",
    garage_door: "Garagedeur",
    gate: "Poort",
    door: "Deur",
    window: "Raam",
    motion: "Bewegingssensor",
    temperature: "Temperatuursensor",
    humidity: "Vochtigheidssensor",
    climate: "Thermostaat",
    media: "Mediaspeler",
    camera: "Camera",
    lock: "Slot",
    alarm_panel: "Alarmpaneel",
    fan: "Ventilator",
    vacuum: "Stofzuiger",
    battery: "Batterij",
    smoke: "Rookmelder",
    co: "CO-melder",
    gas: "Gasmelder",
    heat: "Hittemelder",
    water_leak: "Lekkagemelder",
    valve: "Klep",
    siren: "Sirene",
    control: "Bediening",
    other: "Apparaat",
  },
  actions: {
    "lock.lock": "Vergrendelen",
    "lock.unlock": "Ontgrendelen",
    "lock.open": "Klink openen",
    "alarm_control_panel.alarm_arm_home": "Inschakelen, thuis",
    "alarm_control_panel.alarm_arm_away": "Inschakelen, weg",
    "alarm_control_panel.alarm_arm_night": "Inschakelen, nacht",
    "alarm_control_panel.alarm_arm_vacation": "Inschakelen, vakantie",
    "alarm_control_panel.alarm_arm_custom_bypass": "Inschakelen, met uitzonderingen",
    "alarm_control_panel.alarm_disarm": "Uitschakelen",
    "cover.open_cover": "Openen",
    "cover.close_cover": "Sluiten",
    "cover.stop_cover": "Stoppen",
    "cover.set_cover_position": "Naar een stand",
    "cover.open_cover_tilt": "Lamellen openen",
    "cover.close_cover_tilt": "Lamellen sluiten",
    "cover.set_cover_tilt_position": "Lamellen kantelen",
    "valve.open_valve": "Openen",
    "valve.close_valve": "Sluiten",
    "siren.turn_on": "Sirene laten klinken",
    "siren.turn_off": "Sirene stilzetten",
    "script.turn_on": "Script starten",
    "script.turn_off": "Script stoppen",
    "scene.turn_on": "Scène activeren",
    "button.press": "Op de knop drukken",
    "input_button.press": "Op de knop drukken",
    "automation.turn_on": "Automatisering aanzetten",
    "automation.turn_off": "Automatisering uitzetten",
    turn_on: "Aanzetten",
    turn_off: "Uitzetten",
    other: "Aanpassen",
  },
  dialog: {
    cancel: "Annuleren",
    nameThere: (name) => `Heet in Home Assistant: ${name}`,
    note: "Deze extra stap voorkomt alleen een verkeerde tik.",
    position: (percent) => `Stand: ${percent}`,
    tilt: (percent) => `Kanteling: ${percent}`,
    setTo: (value) => `Zet op: ${value}`,
  },
  relative: {
    now: "zojuist",
    minutes: (count, future) =>
      future
        ? `over ${plural(count, "minuut", "minuten")}`
        : `${plural(count, "minuut", "minuten")} geleden`,
    hours: (count, future) => (future ? `over ${count} uur` : `${count} uur geleden`),
    days: (count, future) =>
      future ? `over ${plural(count, "dag", "dagen")}` : `${plural(count, "dag", "dagen")} geleden`,
    spanMinutes: (count) => plural(count, "minuut", "minuten"),
    spanHours: (count) => `${count} uur`,
    spanDays: (count) => plural(count, "dag", "dagen"),
  },
  cards: nlCards,
  pages: nlPages,
};
