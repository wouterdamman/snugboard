// The English words of the safety settings. Fetched with their page.
import type { SafetyWords } from "./safety.ts";

const days = (hours: number): string =>
  hours % 24 !== 0 ? `${hours} hours` : hours === 24 ? "1 day" : `${hours / 24} days`;

export const WORDS: SafetyWords = {
  intro:
    "These settings protect the house. They change nothing in Home Assistant. Nothing is kept until you choose Done.",
  lost: {
    text: "The safety settings were damaged and are gone. Until you save them again, everything asks first. Choose them again and choose Done, also when there is nothing to choose.",
    less: "Only what you chose here asks first, and what always asks, such as a lock",
  },
  copy: (when) =>
    `These settings were damaged and came back from a copy of ${when}. What was chosen after that is not in it. Look at every part and choose Done, also when nothing has to change.`,
  fresh: {
    title: "Use these settings from now on?",
    text: "Until now everything asked first. After this:",
    yes: "Use these settings",
    no: "Go back, change nothing yet",
  },
  kinds: {
    switch: "Switch",
    button: "Button",
    input_button: "Button",
    input_boolean: "Switch in Home Assistant",
    script: "Script",
    automation: "Automation",
    scene: "Scene",
    cover: "Blind",
    light: "Lamp",
    fan: "Fan",
  },
  setup: {
    title: "Does a switch open a door?",
    text: "A switch can open a door, gate or garage, and nothing in Home Assistant says so. Choose the ones that do, and Snugboard asks before it does something. Buttons, scripts, scenes and automations always ask. Nothing like that here, or not sure? Go on, you can choose them later under Security.",
    empty: "There are no switches in this home.",
    others: "Blinds, lamps and fans",
    othersText:
      "Does one of these open a door, gate or garage? Choose it here. What Home Assistant calls a garage door or a gate is not in the list: it asks already.",
  },
  lists: {
    deliberate: {
      title: "Ask first",
      text: "Is there a switch or blind that opens a door, gate or garage? Choose it here, and Snugboard asks before it does something. Buttons, scripts, scenes, automations, locks, alarm panels, garage doors, gates and valves always ask.",
      none: "There are no switches, lamps or blinds in this home.",
      less: (name) => `${name}: one tap is enough, nothing asks first`,
    },
    not_asked: {
      title: "Need not ask",
      text: "Scripts, scenes, buttons and automations always ask first, because they can open a door and nothing in Home Assistant says so. Choose the ones that only do harmless things, and one tap is enough. What you chose under Ask first goes on asking, and so does a scene with a lock in it.",
      none: "There are no scripts, scenes, buttons or automations in this home that can do without asking.",
      less: (name) => `${name}: one tap is enough, nothing asks first`,
    },
    inside: {
      title: "Doors and windows inside",
      text: "Choose the ones that are inside the house. Security and the room on Home no longer say that they are open.",
      none: "There are no doors or windows in this home.",
      less: (name) => `${name}: nothing says that it is open`,
    },
    not_watched: {
      title: "Off the Security page",
      text: "Choose what does not belong there, such as a sensor on a washing machine. You no longer see there that it is open or stopped reporting. An alarm, such as smoke, gas, water or carbon monoxide, always shows.",
      none: "The Security page is empty.",
      less: (name) => `${name}: only an alarm of it still shows`,
    },
    expected: {
      title: "Must be there",
      text: "Choose the sensors that this house must have. When one is gone from Home Assistant or says nothing, Snugboard says that it does not report.",
      none: "There are no detectors, doors, windows or locks in this home.",
      less: (name) => `${name}: when it is gone, nothing says so`,
    },
  },
  old: {
    title: "When is a state old?",
    text: "A detector or a thermometer that said nothing new for this long shows how old its state is. It gives no warning: many detectors only speak when something changes, so an old state can be fine. To hear that a sensor is gone, choose it under Must be there.",
    option: days,
    less: (hours) => `A detector only says how old its state is after ${days(hours)}`,
  },
  chosen: (count) => (count === 0 ? "None chosen" : `${count} chosen`),
  search: "Search by name or room",
  more: (count) => `And ${count} more. Type a part of the name to find one.`,
  nothingFound: "Nothing has that name.",
  gone: "Not in Home Assistant now",
  allDetectors: (count) =>
    count === 1 ? "Choose the 1 detector of this house" : `Choose all ${count} detectors`,
  allChosen: "All detectors are chosen.",
  question: {
    title: "This makes the house less safe",
    text: "This is what changes:",
    yes: "Make it less safe",
    no: "Go back, change nothing yet",
  },
};
