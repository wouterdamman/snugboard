// The English words of the edit mode. Fetched with it, never in the first load.
import type { EditWords } from "./edit.ts";

export const WORDS: EditWords = {
  bar: "Change the dashboard",
  layer: {
    user: "You are changing your own dashboard.",
    house: "You are changing the dashboard for everybody.",
  },
  opening: "Reading the settings",
  cancel: "Cancel",
  done: "Done",
  saving: "Saving",
  problems: {
    conflict:
      "The settings were just changed somewhere else. Your changes are on top of that now. Look at the result and choose Done again.",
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
};
