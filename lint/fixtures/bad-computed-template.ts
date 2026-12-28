export function bad(el: HTMLElement, x: string): void { Object.assign(el, { ["outerHTML"]: x }); }
