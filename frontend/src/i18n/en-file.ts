// The English words of the page with the files. Fetched with it.
import type { FileWords } from "./file.ts";

export const WORDS: FileWords = {
  save: {
    title: "Save to a file",
    text: {
      user: "What you changed for yourself. The safety settings are never in it.",
      house: "What was changed for everybody. The safety settings are never in it.",
    },
    empty: {
      user: "You changed nothing for yourself yet, so there is nothing to save.",
      house: "Nothing was changed for everybody yet, so there is nothing to save.",
    },
    names: (count) =>
      count === 1
        ? "With the 1 name of a room or thing"
        : `With the ${count} names of rooms and things`,
    namesNote:
      "These are names that somebody typed. They can say who lives here and who sleeps where. Take names along only in a copy that stays with you.",
    easier: "With larger text, contrast and the like",
    easierNote: "That can say something about a person.",
    ids: "Look at the file before you share it. The ids of Home Assistant are always in it, and an id such as light.anna holds a name too.",
    act: "Save the file",
    done: "The file is ready. Look in the downloads of this device.",
    same: "No file? This is the same as text, to copy and keep.",
  },
  take: {
    title: "Use a file",
    text: {
      user: "It takes the place of your own changes. You see first what it does, and nothing is kept until you choose Done. What the file left out stays as it is.",
      house:
        "It takes the place of the changes for everybody. You see first what it does, and nothing is kept until you choose Done. What the file left out stays as it is.",
    },
    trust:
      "Use only a file from somebody you trust. It cannot open or switch anything, but it can hide rooms and change names.",
    choose: "Choose a file",
    paste: "Or paste the text of a file",
    look: "Look at the text",
    reading: "Looking at the file",
    nothing: "This file changes nothing. Everything is like that already.",
  },
  wrong: {
    notAFile: "This is not a file of Snugboard. Nothing changed.",
    newer:
      "This file is from a newer version of Snugboard. Update Snugboard here first. Nothing changed.",
    tooLarge: "This file is too large. Nothing changed.",
    safety:
      "This file tries to change the safety settings. A file can never do that, so nothing of it is used.",
    settings: "Something in this file is not right, so nothing of it is used.",
  },
  places: "The place in the file:",
  result: {
    title: "What the file changes",
    text: {
      user: "For you. Choose Done to keep it, or Cancel to leave everything as it was.",
      house: "For everybody. Choose Done to keep it, or Cancel to leave everything as it was.",
    },
    look: "How it looks. You see it on this page already.",
    order: "The order of the rooms.",
    modules: "What stands on Home besides the rooms: the clock, Now and the controls.",
    hidden: { rooms: "Rooms that go away:", items: "Things that go away:" },
    shown: { rooms: "Rooms that come back:", items: "Things that come back:" },
    renamed: "Other names:",
    name: (was, name) => `${was} becomes ${name}`,
    ownName: (was) => `${was} gets its name in Home Assistant again`,
    pages: "Rooms with other things on their page:",
    all: (count) => `Show all ${count}`,
    missing: (count) =>
      count === 1
        ? "1 thing in it is not in this home:"
        : `${count} things in it are not in this home:`,
    missingNote: "They do nothing here. The rest of the file works.",
    example: "The first rooms on Home",
    drop: "Do not use this file",
    dropped: "The file is not used. Everything is as it was.",
  },
};
