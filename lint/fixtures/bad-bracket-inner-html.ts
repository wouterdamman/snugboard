export function bad(el: HTMLElement, name: string): void {
  el["innerHTML"] = name;
}
