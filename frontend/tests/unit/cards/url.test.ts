// localUrl (contract 1.3, section 7, threat T09): attacked with encoded and double-encoded
// slashes, backslashes, dot segments, other hosts, control characters, tabs and newlines inside,
// user info, very long input and values that are not texts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCAL_URL_MAX_LENGTH, LOCAL_URL_PREFIXES, localUrl } from "../../../src/cards/base/url.ts";

const GOOD = [
  "/api/camera_proxy/camera.front_door?token=0123abcdef",
  "/api/camera_proxy/camera.front",
  "/api/media_player_proxy/media_player.living_room?token=abc&cache=123",
  "/api/image/serve/0123456789abcdef/512x512",
  "/local/pictures/lamp.png",
  "/local/a.png",
  "/local/my%20plan.png",
  "/local/dir/",
  "/local/a-b_c~d.e/f.svg?v=3",
  "/local/a.png?x=1,2+3&y=%20z",
  "/local/...",
  "/local/.hidden",
  "/local/a%7Eb",
  `/local/${"a".repeat(2000)}`,
];

test("an exact prefix with plain characters passes, and is returned unchanged", () => {
  for (const url of GOOD) assert.equal(localUrl(url), url, url);
  assert.equal(LOCAL_URL_PREFIXES.length, 4);
});

const BAD: [string, string][] = [
  // schemes, hosts, user info
  ["javascript scheme", "javascript:alert(1)"],
  ["javascript with a prefix", "javascript:/local/a.png"],
  ["data scheme", "data:image/png;base64,AAAA"],
  ["blob", "blob:https://x/1"],
  ["http", "http://evil.example/local/a.png"],
  ["https", "https://evil.example/api/camera_proxy/x"],
  ["protocol relative", "//evil.example/local/a.png"],
  ["protocol relative with prefix", "//local/a.png"],
  ["backslash host", "/\\evil.example/local/a.png"],
  ["slash backslash", "/\\/evil.example"],
  ["user info", "/local/@evil.example/a.png"],
  ["user info after the prefix", "/local/user:pass@evil.example"],
  ["colon in a path", "/local/a:b"],
  ["scheme in a path", "/local/javascript:alert(1)"],
  ["relative path", "local/a.png"],
  ["a bare name", "a.png"],
  ["empty", ""],
  ["just a slash", "/"],
  // prefixes
  ["prefix only", "/local/"],
  ["prefix and a query only", "/local/?a=1"],
  ["camera prefix only", "/api/camera_proxy/"],
  ["prefix with another case", "/Local/a.png"],
  ["prefix in capitals", "/API/CAMERA_PROXY/x"],
  ["prefix without the last slash", "/local"],
  ["prefix with a typo", "/loca1/a.png"],
  ["a longer name that starts like a prefix", "/localx/a.png"],
  ["prefix not at the start", "x/local/a.png"],
  ["a space before the prefix", " /local/a.png"],
  ["a space after", "/local/a.png "],
  // paths with side effects, same origin
  ["webhook", "/api/webhook/abc"],
  ["hassio ingress", "/api/hassio_ingress/abc/x"],
  ["the api", "/api/states"],
  ["websocket", "/api/websocket"],
  ["the auth", "/auth/token"],
  ["camera stream", "/api/camera_proxy_stream/camera.x"],
  ["config entries", "/api/config/config_entries"],
  // dot segments
  ["dot dot", "/local/../api/webhook/x"],
  ["dot dot at the end", "/local/a/.."],
  ["dot dot only", "/local/.."],
  ["dot", "/local/./a.png"],
  ["dot at the end", "/local/a/."],
  ["dot only", "/local/."],
  ["dot dot and a slash", "/local/../"],
  ["image serve dot dot", "/api/image/serve/../../webhook/x"],
  ["camera dot dot", "/api/camera_proxy/../webhook/x"],
  ["dot dot in the query path", "/local/a/../b?x=1"],
  // encoded dots and slashes, also twice
  ["encoded dots", "/local/%2e%2e/api/webhook/x"],
  ["encoded dots in capitals", "/local/%2E%2E/x"],
  ["encoded dots, mixed case", "/local/%2e%2E/x"],
  ["one encoded dot", "/local/%2e/x"],
  ["half encoded dots", "/local/.%2e/x"],
  ["half encoded dots, other half", "/local/%2e./x"],
  ["encoded slash", "/local/a%2fb"],
  ["encoded slash in capitals", "/local/a%2Fb"],
  ["encoded slash first", "/local/%2f/evil.example"],
  ["encoded slashes and dots", "/local/%2e%2e%2f%2e%2e%2fapi/x"],
  ["double encoded slash", "/local/a%252fb"],
  ["double encoded dot", "/local/%252e%252e/x"],
  ["double encoded slash, capitals", "/local/a%252Fb"],
  ["triple encoded", "/local/a%25252fb"],
  ["encoded percent alone", "/local/a%25b"],
  ["encoded backslash", "/local/a%5cb"],
  ["encoded backslash in capitals", "/local/a%5Cb"],
  ["encoded dots in the query", "/local/a.png?x=%2e%2e%2f"],
  ["encoded slash in the query", "/local/a.png?x=%2f"],
  ["double encoded in the query", "/local/a.png?x=%252f"],
  // backslashes
  ["backslash", "/local/a\\b"],
  ["backslash dot dot", "/local/..\\x"],
  ["backslash first", "/local/\\evil.example"],
  ["backslash in the query", "/local/a.png?x=\\y"],
  // control characters, tabs, newlines inside
  ["tab inside the scheme trick", "java\tscript:alert(1)"],
  ["tab inside the prefix", "/lo\tcal/a.png"],
  ["tab inside the path", "/local/a\tb"],
  ["newline inside the prefix", "/loc\nal/a.png"],
  ["newline inside the path", "/local/a\nb"],
  ["carriage return", "/local/a\rb"],
  ["newline at the end", "/local/a.png\n"],
  ["newline at the start", "\n/local/a.png"],
  ["tab at the start", "\t/local/a.png"],
  ["tab after the prefix", "/local/\t//evil.example"],
  ["null byte", "/local/a\u0000b"],
  ["escape character", "/local/a\u001bb"],
  ["delete character", "/local/a\u007fb"],
  ["encoded null", "/local/a%00b"],
  ["encoded newline", "/local/a%0ab"],
  ["encoded tab", "/local/a%09b"],
  ["encoded carriage return", "/local/a%0db"],
  ["encoded delete", "/local/a%7fb"],
  ["encoded high byte", "/local/a%c0%aeb"],
  ["encoded utf-8", "/local/caf%C3%A9.png"],
  ["line separator", "/local/a\u2028b"],
  ["zero width space", "/local/a\u200bb"],
  ["right to left override", "/local/a\u202eb"],
  ["byte order mark", "\ufeff/local/a.png"],
  // other characters
  ["a space", "/local/my plan.png"],
  ["a non-ascii letter", "/local/caf\u00e9.png"],
  ["a full-width slash", "/local/\uff0f\uff0fevil"],
  ["a full-width dot", "/local/\uff0e\uff0e/x"],
  ["an ideographic full stop", "/local/\u3002\u3002/x"],
  ["a fragment", "/local/a.png#x"],
  ["a quote", '/local/a"b'],
  ["an apostrophe", "/local/a'b"],
  ["angle brackets", "/local/<img>"],
  ["a closing angle bracket", "/local/a>b"],
  ["parentheses", "/local/a(1)"],
  ["a semicolon", "/local/a;b"],
  ["a second question mark", "/local/a.png?x=1?y=2"],
  ["a colon in the query", "/local/a.png?x=a:b"],
  ["an at sign in the query", "/local/a.png?x=@y"],
  ["a space in the query", "/local/a.png?x=a b"],
  ["a bad percent", "/local/a%zz"],
  ["a bad percent at the end", "/local/a%"],
  ["a short percent", "/local/a%2"],
  // empty segments
  ["a double slash", "/local//evil.example/a.png"],
  ["a double slash later", "/local/a//b"],
  ["a triple slash", "/local///x"],
  ["a double slash in the camera path", "/api/camera_proxy//x"],
];

test("everything hostile gives null", () => {
  for (const [name, url] of BAD)
    assert.equal(localUrl(url), null, `${name}: ${JSON.stringify(url)}`);
  assert.ok(BAD.length > 100);
});

test("a very long input is refused at once", () => {
  assert.equal(localUrl(`/local/${"a".repeat(LOCAL_URL_MAX_LENGTH)}`), null);
  assert.equal(
    localUrl(`/local/${"a".repeat(LOCAL_URL_MAX_LENGTH - 7)}`),
    `/local/${"a".repeat(LOCAL_URL_MAX_LENGTH - 7)}`,
  );
  assert.equal(localUrl(`/local/${"a".repeat(LOCAL_URL_MAX_LENGTH - 6)}`), null, "one over");
  const huge = `/local/${"%2e".repeat(2_000_000)}`;
  const start = performance.now();
  assert.equal(localUrl(huge), null);
  assert.equal(localUrl(`/local/${"a/".repeat(5_000_000)}`), null);
  assert.equal(localUrl("a".repeat(50_000_000)), null);
  assert.ok(performance.now() - start < 50, "a long input costs nothing");
});

test("a long input that fits is still linear, no catastrophic pattern", () => {
  const worst = `/local/${"a%2".repeat(600)}!`;
  const start = performance.now();
  assert.equal(localUrl(worst), null);
  assert.equal(localUrl(`/local/${"a.".repeat(1000)}?${"=&".repeat(10)}`) !== undefined, true);
  assert.ok(performance.now() - start < 50);
});

test("what is not a text gives null", () => {
  class Url {
    toString() {
      return "/local/a.png";
    }
  }
  const values: unknown[] = [
    undefined,
    null,
    0,
    1,
    Number.NaN,
    true,
    false,
    {},
    [],
    ["/local/a.png"],
    { toString: () => "/local/a.png" },
    { href: "/local/a.png" },
    new Url(),
    new String("/local/a.png"),
    Symbol("/local/a.png"),
    () => "/local/a.png",
    10n,
    new URL("http://localhost/local/a.png"),
    new Uint8Array([47]),
  ];
  for (const value of values) assert.equal(localUrl(value), null, String(typeof value));
});

test("it never rewrites: what is returned is the very text that was checked", () => {
  for (const url of GOOD) assert.equal(Object.is(localUrl(url), url), true);
});

test("every answer is null or one of the four prefixes followed by plain characters", () => {
  // a small search over strings made of the troublesome pieces
  const pieces = [
    "/",
    ".",
    "..",
    "%2e",
    "%2f",
    "%5c",
    "%25",
    "\\",
    "a",
    "?",
    "=",
    "\t",
    "\n",
    ":",
    "@",
    "%",
    "//",
    "/local/",
    "%20",
  ];
  let tried = 0;
  const walk = (text: string, depth: number) => {
    for (const prefix of LOCAL_URL_PREFIXES) {
      const answer = localUrl(prefix + text);
      tried += 1;
      if (answer === null) continue;
      assert.equal(answer, prefix + text);
      assert.doesNotMatch(
        text.split("?")[0] ?? "",
        /(^|\/)\.\.?(\/|$)/,
        "a dot segment got through",
      );
      assert.doesNotMatch(text, /%2e|%2f|%5c|%25/i);
      assert.doesNotMatch(text, /[\\\t\n:@#<>"' ]/);
      assert.doesNotMatch(text.split("?")[0] ?? "", /\/\/|^\//, "an empty segment got through");
    }
    if (depth === 0) return;
    for (const piece of pieces) walk(text + piece, depth - 1);
  };
  walk("", 4);
  assert.ok(tried > 10_000);
});
