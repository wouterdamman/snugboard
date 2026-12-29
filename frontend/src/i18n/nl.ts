// The Dutch words. One typed object: a key that is missing or extra does not compile.

import type { Messages } from "./messages.ts";
import { nlCards } from "./nl-cards.ts";

const plural = (count: number, one: string, many: string): string =>
  `${count} ${count === 1 ? one : many}`;

export const nl: Messages = {
  tile: {
    on: (count) => `${count} aan`,
    off: "Uit",
    attention: "Open",
    // Short on purpose: "Controleer sensor" needs two lines in a tile (placeholder, see the design guide).
    checkSensor: "Check sensor",
    alarm: "Alarm",
    // Short on purpose: "Niet beschikbaar" is cut off in a tile (placeholder, see the design guide).
    unavailable: "Geen data",
    loading: "Laden",
    empty: "Leeg",
    stale: "Oude gegevens",
    offline: "Offline",
    unnamed: "Kamer",
    failed: "Schakelen mislukt",
    failedSome: (failed, total) => `${failed} van ${total} mislukt`,
    failedSomeLong: (failed, total) => `${failed} van ${total} lampen niet geschakeld`,
    noAnswer: "Geen antwoord",
    noAnswerLong: (unknown, total) =>
      `Geen antwoord van ${unknown} van ${total} lampen, misschien zijn ze geschakeld`,
    lightsUnavailable: (count) => `${count} zonder data`,
    lightsUnavailableLong: (count) =>
      count === 1 ? "1 lamp is niet beschikbaar" : `${count} lampen zijn niet beschikbaar`,
    noLights: (room) => `De lampen in ${room} zijn niet beschikbaar`,
    switching: "Schakelt",
    noTemperature: "Geen temperatuur",
    humidity: "Luchtvochtigheid",
    lightsOff: (room) => `Zet de lampen in ${room} uit`,
    lightsOn: (room) => `Zet de lampen in ${room} aan`,
  },
  notice: {
    loading: "Laden",
    offline: "Offline",
    stale: "Oude gegevens",
    silent: "Meldt niet",
    empty: "Leeg",
  },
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
  },
  dialog: {
    cancel: "Annuleren",
    note: "Deze extra stap voorkomt alleen een verkeerde tik.",
    position: (percent) => `Stand: ${percent}`,
    tilt: (percent) => `Kanteling: ${percent}`,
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
  },
  cards: nlCards,
};
