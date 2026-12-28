export function bad(el: HTMLElement, x: string): void { el["srcdoc" as keyof HTMLElement] = x as never; }
