export function bad(code: string): unknown {
  return new Function(code)();
}
