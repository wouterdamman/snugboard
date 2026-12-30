// The English words of the edit mode. Fetched with it, never in the first load.
import type { EditWords } from "./edit.ts";

export const WORDS: EditWords = {
  bar: "Change the dashboard",
  layer: {
    user: "You are changing your own dashboard.",
    house:
      "You are changing the dashboard for everybody. What you changed for yourself is not on the screen now.",
  },
  switchTo: { user: "Only for me", house: "For everybody" },
  opening: "Reading the settings",
  cancel: "Cancel",
  done: "Done",
  saving: "Saving",
  problems: {
    conflict: "Your changes are on top of that now. Look at the result and choose Done again.",
    unsure: "There was no answer. It may have been saved. Choose Done to try again.",
    offline: "There is no connection. Nothing was saved.",
    tooFast: "That was too fast. Wait a few seconds and choose Done again.",
    readOnly:
      "The settings cannot be changed now. An administrator can see why in Home Assistant, under Settings, System, Repairs.",
    disk: "Home Assistant could not save it. The disk may be full.",
    notAllowed: "You may not change this. Ask an administrator.",
    outdated: "Snugboard was updated. Reload the page to make changes.",
    refused: "Home Assistant did not accept this change. Nothing was saved.",
    failed: "That did not work. Nothing was saved.",
  },
  others: {
    before: "Just changed on another screen:",
    after: ".",
    order: "the order of the rooms",
    hidden: (room) => `${room} is hidden`,
    shown: (room) => `${room} is shown`,
    other: "other settings",
    mine: "(yours is used)",
    more: (count) => `and ${count} more`,
  },
  home: {
    hold: "Hold a room for a moment and drag it, or use its arrows.",
    drag: "Drag a room to another place, or use its arrows.",
    earlier: (room) => `Move ${room} forward`,
    later: (room) => `Move ${room} back`,
    hideWord: "Hide",
    showWord: "Show",
    hideRoom: (room) => `Hide ${room}`,
    showRoom: (room) => `Show ${room}`,
    hidden: "Hidden",
    moved: (room, place, total, floor) =>
      `${room} is now ${place} of ${total}${floor === "" ? "" : ` on ${floor}`}.`,
    nowHidden: (room) =>
      `${room} is hidden. That only tidies the screen: it does not stop anyone from seeing or using it.`,
    nowShown: (room) => `${room} is shown again.`,
    stays: (room, floor) =>
      `${room} stays ${floor === "" ? "where it was" : `on ${floor}`}. You choose the floor of a room in Home Assistant, under Settings, Areas.`,
  },
};
