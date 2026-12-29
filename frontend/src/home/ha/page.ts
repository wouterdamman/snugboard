// Whether the page is visible, for the active check (threat model T14): the check runs while the
// page is visible and at once when it becomes visible again. A test gives its own.

export interface PageVisibility {
  visible(): boolean;
  /** Calls `listener` when visibility changes. Returns the function that stops it. */
  onChange(listener: () => void): () => void;
}

const nothing = () => {};

export const browserPage: PageVisibility = {
  visible: () => typeof document === "undefined" || document.visibilityState !== "hidden",
  onChange(listener) {
    if (typeof document === "undefined") return nothing;
    document.addEventListener("visibilitychange", listener);
    return () => document.removeEventListener("visibilitychange", listener);
  },
};
