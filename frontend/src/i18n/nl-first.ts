// The Dutch words of the first screen: the room tiles, the shared notices, and the message when a
// file does not arrive. They are in the first load; every other word comes with the cards.
import type { FirstMessages } from "./messages.ts";

export const nlFirst: FirstMessages = {
  tile: {
    on: (count) => `${count} aan`,
    off: "Uit",
    attention: "Open",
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
  load: {
    failed: "Een deel van de pagina kon niet worden geladen.",
    retry: "Opnieuw proberen",
    reload: "Pagina opnieuw laden",
    nameTaken:
      'Snugboard kan niet starten. Een andere integratie of een script op deze pagina gebruikt de elementnaam "snugboard-panel" al. Verwijder die, of meld dit bij het Snugboard-project.',
  },
};
