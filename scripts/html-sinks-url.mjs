// The one allowed way for data to reach `src` (contract 1.3, section 7, threat T09). Data reaches
// the address of a picture only through `localUrl()` (frontend/src/cards/base/url.ts), as the
// whole value of the attribute `src` of an `<img>`, and nowhere else: not `href`, not `style`,
// not the `src` of an iframe, script, video or anything but a picture. A net for mistakes, not a
// wall: a function that is also called `localUrl` but defined elsewhere is not noticed, and review
// reads every `src`.

// The call: only plain names and dots, `?.` and `?` in the argument. No nested call, no template, no brace.
const CALL = String.raw`localUrl\(\s*[\w.?]*\s*\)(?:\s*\?\?\s*nothing)?`;
const EXPRESSION = String.raw`\$\{\s*${CALL}\s*\}`;
// The whole value, with or without quotes, and nothing after it but the end of the attribute.
const WHOLE_VALUE = new RegExp(
  `^[\\s"']?\\.?[Ss][Rr][Cc]\\s*=\\s*(?:${EXPRESSION}|"${EXPRESSION}"|'${EXPRESSION}')(?=[\\s/>]|$)`,
);

/**
 * True when the attribute that starts at `index` of the template `body` is `src` (or `.src`) with
 * the value `${localUrl(name)}` on an `<img>`. `index` is where the check for url attributes
 * matched, which includes the character before the name.
 */
export function isLocalUrlBinding(body, index) {
  if (!WHOLE_VALUE.test(body.slice(index))) return false;
  // The tag that holds the attribute. If it cannot be read, say no.
  const tag = /<\s*([A-Za-z][\w-]*)(?:\s[^<>]*)?$/.exec(body.slice(0, index + 1));
  return tag !== null && (tag[1] ?? "").toLowerCase() === "img";
}
