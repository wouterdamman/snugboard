import assert from "node:assert/strict";
import { test } from "node:test";
import { isOurAddress, nameTakenText } from "../../src/name-taken.ts";

test("only /snugboard and what is under it is our address", () => {
  for (const ours of ["/snugboard", "/snugboard/", "/snugboard/lamps", "/snugboard/room/a%2Fb"]) {
    assert.equal(isOurAddress(ours), true, ours);
  }
  for (const other of [
    "",
    "/",
    "/snugboardx",
    "/snugboard-panel",
    "/Snugboard",
    "/x/snugboard",
    "//snugboard",
    "/lovelace/snugboard",
    "snugboard",
  ]) {
    assert.equal(isOurAddress(other), false, other);
  }
});

test("the text is in our own words in both languages, and names the element, not the page", () => {
  const en = nameTakenText("en");
  const nl = nameTakenText("nl-NL");
  assert.notEqual(en, nl);
  assert.match(en, /Snugboard cannot start/);
  assert.match(nl, /Snugboard kan niet starten/);
  for (const text of [en, nl]) assert.ok(text.includes('"snugboard-panel"'));
  // Any other language is English.
  assert.equal(nameTakenText("fr"), en);
  assert.equal(nameTakenText(undefined), en);
  assert.equal(nameTakenText(" NL "), nl);
});
