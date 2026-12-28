export function bad(x: string): Document { return new DOMParser().parseFromString(x, "text/html"); }
