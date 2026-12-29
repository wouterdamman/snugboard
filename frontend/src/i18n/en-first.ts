// The English words of the first screen: the room tiles, the shared notices, and the message when a
// file does not arrive. They are in the first load; every other word comes with the cards.
import type { FirstMessages } from "./messages.ts";

export const enFirst: FirstMessages = {
  tile: {
    on: (count) => `${count} on`,
    off: "Off",
    attention: "Open",
    checkSensor: "Check sensor",
    alarm: "Alarm",
    unavailable: "Unavailable",
    notKnown: "Not known",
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
  load: {
    failed: "Part of the page could not be loaded.",
    retry: "Try again",
    reload: "Reload the page",
    nameTaken:
      'Snugboard cannot start. Another integration or script on this page already uses the element name "snugboard-panel". Remove it, or report this at the Snugboard project.',
  },
  shell: {
    navigation: "Pages",
    home: "Home",
    lamps: "Lamps",
    climate: "Climate",
    security: "Security",
    loose: "No room",
    looseCount: (count) =>
      count === 1 ? "1 thing is in no room" : `${count} things are in no room`,
    menu: "Menu of Home Assistant",
    back: "Back to the rooms",
    attention: "Needs attention",
    roomNotFound: "Room not found",
    pageNotFound: "Page not found",
    toHome: "Go to the rooms",
    otherRooms: "Other rooms",
    rooms: "Rooms",
    noRooms: "There are no rooms yet.",
    noRoomsHelp:
      "Make them in Home Assistant, under Settings, Areas. They appear here by themselves.",
  },
};
