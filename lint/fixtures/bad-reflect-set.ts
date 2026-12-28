export function bad(el: HTMLElement, x: string): void { Reflect.set(el, "innerHTML", x); }
