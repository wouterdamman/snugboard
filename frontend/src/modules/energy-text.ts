// Power and energy as text (docs/contracts/3.3d-energy.md, section 2): kW with one decimal, and whole watts under 0.1 kW.
import { formatNumber } from "../i18n/format.ts";

export function powerText(language: string, kw: number): readonly [number: string, unit: string] {
  const size = Math.abs(kw);
  // What rounds to 100 W is 0.1 kW.
  return Math.round(size * 1000) < 100
    ? [formatNumber(language, Math.round(size * 1000)), "W"]
    : [formatNumber(language, size, 1), "kW"];
}
export const powerIn = (language: string, kw: number) => powerText(language, kw).join("\u00a0");
