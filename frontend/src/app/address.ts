// Which page is open, read from an address and written to one (contract 1.9, section 2). The address
// is hostile input: only the exact forms below exist, and a room id is only ever looked up in the
// model. Nothing here is shown to anyone.

export type FixedPage = "home" | "lamps" | "climate" | "media" | "security" | "energy" | "loose";

export type Address =
  | { readonly page: FixedPage }
  /** The id of an area, or of the media player of a TV with a remote (contract 3.3b). */
  | { readonly page: "room" | "remote"; readonly id: string }
  | { readonly page: "unknown" };

/** Home Assistant makes area ids from names; none comes near this. */
const MAX_ID = 255;

export const HOME: Address = { page: "home" };
const UNKNOWN: Address = { page: "unknown" };

export const PAGES: readonly FixedPage[] = [
  "lamps",
  "climate",
  "media",
  "security",
  "energy",
  "loose",
];

/** The address of one room or one remote. Everything that comes in can be hostile. */
export const idAddress = (page: unknown, id: unknown): Address =>
  (page === "room" || page === "remote") &&
  typeof id === "string" &&
  id !== "" &&
  id.length <= MAX_ID
    ? { page, id }
    : UNKNOWN;
export const roomAddress = (id: unknown): Address => idAddress("room", id);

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
  if (parts.length !== 2 || id === undefined) return UNKNOWN;
  try {
    return idAddress(kind, decodeURIComponent(id));
  } catch {
    // "%" without two digits after it.
    return UNKNOWN;
  }
}

export const pathOf = (address: Address): string =>
  "id" in address
    ? `/${address.page}/${encodeURIComponent(address.id)}`
    : /^(home|unknown)$/.test(address.page)
      ? ""
      : `/${address.page}`;

export const sameAddress = (a: Address, b: Address): boolean =>
  a.page === b.page && pathOf(a) === pathOf(b);
