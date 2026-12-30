// The words about security for the home. In the first load; the other words of the pages are not.
import { enSecurityLine } from "./en-security-line.ts";
import { languageOf } from "./first.ts";
import type { SecurityStripMessages } from "./messages-pages.ts";
import { nlSecurityLine } from "./nl-security-line.ts";

export function securityLineWords(language: unknown): SecurityStripMessages {
  return languageOf(language) === "nl" ? nlSecurityLine : enSecurityLine;
}
