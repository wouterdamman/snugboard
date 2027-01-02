// The English words of the pencil in a room. Fetched with its page.
import type { RoomWords } from "./room.ts";

export const WORDS: RoomWords = {
  hint: "Change the order, hide what you do not need, or give things another name. Nothing changes in Home Assistant.",
  hintLoose:
    "Hide what you do not need, or give things another name. Nothing changes in Home Assistant. There you can also give a thing a room.",
  nameOfRoom: "Name of the room",
  nameOf: (name) => `Another name for ${name}`,
  nameHelp: (name) => `Leave it empty for the name in Home Assistant: ${name}.`,
  earlier: (name) => `Move ${name} forward`,
  later: (name) => `Move ${name} back`,
  hideWord: "Hide",
  showWord: "Show",
  nameWord: "Name",
  awayWord: "Take away",
  hideThing: (name) => `Hide ${name}`,
  showThing: (name) => `Show ${name}`,
  rename: (name) => `Name for ${name}`,
  away: (name) => `Take away ${name}`,
  hidden: "Hidden",
  from: (room) => `From ${room}`,
  moved: (name, place, total) => `${name} is now ${place} of ${total}.`,
  nowHidden: (name) =>
    `${name} is hidden on every page and does not count on the tile. That only tidies the screen: it does not stop anyone from seeing or using it, and Security still shows it.`,
  nowShown: (name) => `${name} is shown again.`,
  nowAway: (name, room) => `${name} is off this page. You still find it in ${room}.`,
  stays: (name) => `${name} stays with things of its kind.`,
  extra: {
    title: "Also show from another room",
    text: "Choose what this page shows as well. It stays in its own room too, and the lamp button of the tile does not switch it.",
    none: "There is nothing in another room.",
  },
  controls: {
    title: "Buttons and controls",
    text: "Choose which helpers, scripts, scenes, buttons and automations you can use on this page. Scripts, scenes, buttons and automations ask first. An administrator can change that for one thing, under Security.",
    none: "There are no helpers, scripts, scenes, buttons or automations in this home. You can make them in Home Assistant.",
  },
  light: {
    title: "What lights this room up",
    text: "The tile gets a coloured line when the room is in use.",
    auto: "Automatic: a lamp that is on, music or video, or a sensor that sees somebody",
    autoShort: "Automatic",
    asHouse: "As for everybody",
    choose: "Only what I choose",
    never: "Nothing",
    none: "There is nothing that can say it.",
  },
  chosen: (count) => (count === 0 ? "None chosen" : `${count} chosen`),
  search: "Search by name or room",
  more: (count) => `And ${count} more. Type a part of the name to find one.`,
  nothingFound: "Nothing has that name.",
  gone: "Not in Home Assistant now",
};
