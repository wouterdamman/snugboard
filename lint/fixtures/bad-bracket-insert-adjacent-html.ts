export function bad(el: HTMLElement, name: string): void {
  el["insertAdjacentHTML"]("beforeend", name);
}
