export function bad(el: Element, x: string): void { (el as unknown as { setHTMLUnsafe(s: string): void }).setHTMLUnsafe(x); }
