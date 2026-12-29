// Fable recheck: what the tile makes of hostile sensor states.
import { summariseRoom } from "../../frontend/src/cards/room-state.ts";

function home(temp: string, hum: string) {
  const e = (id: string, value: string) => ({ id, domain: "sensor", name: id, deviceId: null, areaId: "a", hidden: false, category: null, registered: true, iconName: null, state: { value, availability: "available", attributes: new Map(), lastChanged: 0 } });
  return { connection: "connected", freshness: "live", floors: new Map(), devices: new Map(), areas: new Map([["a", { id: "a", name: "A", floorId: null, temperatureEntityId: "sensor.t", humidityEntityId: "sensor.h" }]]), entities: new Map([["sensor.t", e("sensor.t", temp)], ["sensor.h", e("sensor.h", hum)]]) } as never;
}
const cases = ["", " ", "21.5", "+21.5", "-0", "0x1F", "1e3", "1e308", "Infinity", "NaN", "21,5", "21.", ".5", "021", " 21", "21 ", "21\n", "21.5\u200b", "٢١", "２１", "400", "400.0001", "401", "-100", "-100.1", "99999999999999999999", "0.000000000000000001", "0.0000000000000000001", "unknown", "unavailable", "null", "true", "21.5°C", "1_000", "--5", "+-5", "9007199254740993", "100", "100.4", "100.5", "101", "-0.4", "-1"];
for (const c of cases) {
  const s = summariseRoom(home(c, c), "a");
  console.log(`${JSON.stringify(c).padEnd(26)} temperature ${String(s.temperature).padEnd(12)} humidity ${String(s.humidity)}`);
}
