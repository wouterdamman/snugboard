export function bad(code: string): unknown {
  return eval(code);
}
