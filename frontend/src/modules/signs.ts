// The pictures of the signs of Now (contract 3.2, section 5): those that every page has, and our own.
import type { SVGTemplateResult } from "lit";
import { signHere } from "../cards/base/signs.ts";
import { homeIcon } from "../icons/home-paths.ts";
import { icon } from "../icons/icons.ts";
import type { Sign } from "./options.ts";

/** A name of homeIcon, for the signs that no other page has. */
const OURS = /^(washer|dishwasher|car|bin|tv|print|clock)$/;
type Ours = "washer" | "dishwasher" | "car" | "bin" | "tv" | "print" | "clock";

export const drawSign = (sign: Sign): SVGTemplateResult =>
  signHere(sign) ?? (OURS.test(sign) ? homeIcon(sign as Ours) : icon("other"));
