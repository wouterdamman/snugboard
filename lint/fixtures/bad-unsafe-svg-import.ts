import { unsafeSVG } from "lit/directives/unsafe-svg.js";

export const bad = (name: string) => unsafeSVG(name);
