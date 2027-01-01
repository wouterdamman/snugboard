// The Dutch words of the first screen: the room tiles, the shared notices, and the message when a
// file does not arrive. They are in the first load; every other word comes with the cards.
import type { FirstMessages } from "./messages.ts";

export const nlFirst: FirstMessages = {
  tile: {
    inUse: "In gebruik",
    playing: "Speelt",
    on: (count) => `${count} aan`,
    off: "Uit",
    attention: "Open",
    look: "Vraagt aandacht",
    // Short on purpose: "Controleer sensor" needs two lines in a tile (placeholder, see the design guide).
    checkSensor: "Check sensor",
    alarm: "Alarm",
    // Short on purpose: "Niet beschikbaar" is cut off in a tile (placeholder, see the design guide).
    unavailable: "Geen data",
    notKnown: "Niet bekend",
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
    humidity: "Vocht",
    lightsOff: (room) => `Zet de lampen in ${room} uit`,
    lightsOn: (room) => `Zet de lampen in ${room} aan`,
    exceptAsking: "niet wat het eerst vraagt",
  },
  notice: {
    loading: "Laden",
    offline: "Offline",
    stale: "Oude gegevens",
    silent: "Meldt niet",
    empty: "Leeg",
  },
  load: {
    failed: "Een deel van de pagina kon niet worden geladen.",
    retry: "Opnieuw proberen",
    reload: "Pagina opnieuw laden",
  },
  shell: {
    navigation: "Pagina's",
    home: "Thuis",
    lamps: "Lampen",
    climate: "Klimaat",
    media: "Media",
    security: "Beveiliging",
    loose: "Geen kamer",
    looseCount: (count) =>
      count === 1 ? "1 ding staat in geen kamer" : `${count} dingen staan in geen kamer`,
    menu: "Menu van Home Assistant",
    back: "Terug naar de kamers",
    attention: "Vraagt aandacht",
    roomNotFound: "Kamer niet gevonden",
    pageNotFound: "Pagina niet gevonden",
    toHome: "Naar de kamers",
    otherRooms: "Overige kamers",
    rooms: "Kamers",
    look: "Instellingen",
    edit: "Dashboard aanpassen",
    allHidden: "Alle kamers zijn verborgen.",
    noRooms: "Er zijn nog geen kamers.",
    noRoomsHelp:
      "Maak ze in Home Assistant, bij Instellingen, Ruimtes. Ze verschijnen hier vanzelf.",
  },
};
