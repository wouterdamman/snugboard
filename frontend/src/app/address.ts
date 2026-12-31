// Which page is open, read from an address and written to one (contract 1.9, section 2). The address
// is hostile input: only the exact forms below exist, and a room id is only ever looked up in the
// model. Nothing here is shown to anyone.

export type FixedPage = "home" | "lamps" | "climate" | "security" | "loose";

export type Address =
  | { readonly page: FixedPage }
  | { readonly page: "room"; readonly areaId: string }
  | { readonly page: "unknown" };

/** Home Assistant makes area ids from names; none comes near this. */
const MAX_ID = 255;

export const HOME: Address = { page: "home" };
const UNKNOWN: Address = { page: "unknown" };

export const PAGES: readonly FixedPage[] = ["lamps", "climate", "security", "loose"];

export function roomAddress(areaId: unknown): Address {
  return typeof areaId === "string" && areaId !== "" && areaId.length <= MAX_ID
    ? { page: "room", areaId }
    : UNKNOWN;
}

/** `path` is the part of the address after the address of the panel. Never throws. */
export function parsePath(path: unknown): Address {
  if (path === undefined || path === null || path === "" || path === "/") return HOME;
  if (typeof path !== "string" || path[0] !== "/") return UNKNOWN;
  const parts = path.slice(1).split("/");
  // One slash at the end is the same address.
  if (parts.length > 1 && parts[parts.length - 1] === "") parts.pop();
  const kind = parts[0];
  const id = parts[1];
  if (parts.length === 1) {
    const page = PAGES.find((name) => name === kind);
    return page ? { page } : UNKNOWN;
  }
  if (parts.length !== 2 || kind !== "room" || id === undefined) return UNKNOWN;
  try {
    return roomAddress(decodeURIComponent(id));
  } catch {
    // "%" without two digits after it.
    return UNKNOWN;
  }
}

export function pathOf(address: Address): string {
  switch (address.page) {
    case "home":
    case "unknown":
      return "";
    case "room":
      return `/room/${encodeURIComponent(address.areaId)}`;
    default:
      return `/${address.page}`;
  }
}

export function sameAddress(a: Address, b: Address): boolean {
  return a.page === b.page && (a.page !== "room" || (b.page === "room" && a.areaId === b.areaId));
}
