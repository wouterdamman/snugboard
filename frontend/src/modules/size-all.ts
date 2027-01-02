// Puts a number that we worked out in the styles of an element. A template may not bind `style` (scripts/html-sinks-lib.mjs):
// a text in it could add any rule. So a template writes `data-size`, and only a number of that gets through here.
export function sizeAll(root: ParentNode): void {
  for (const element of Array.from(root.querySelectorAll<HTMLElement>("[data-size]")))
    element.style.setProperty("--size", `${Number(element.dataset.size) || 0}`);
}
