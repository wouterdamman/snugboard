import assert from "node:assert/strict";
import { test } from "node:test";
import { cueSignature, STATE_CUES, STATE_NAMES } from "../../../src/design/state-cues.ts";
import { STATE_ICONS } from "../../../src/design/states.ts";
import { ICON_NAMES } from "../../../src/icons/icons.ts";

test("the seven states of 0.6.3 and empty are all there", () => {
  assert.deepEqual([...STATE_NAMES].sort(), [
    "alarm",
    "attention",
    "empty",
    "focus",
    "loading",
    "off",
    "on",
    "unavailable",
  ]);
});

test("every state differs from every other by more than colour", () => {
  const seen = new Map<string, string>();
  for (const name of STATE_NAMES) {
    const signature = cueSignature(name);
    const clash = seen.get(signature);
    assert.equal(clash, undefined, `${name} has the same non-colour cues as ${clash}`);
    seen.set(signature, name);
  }
});

test("every state differs from the plain off state in at least two non-colour cues", () => {
  const base = STATE_CUES.off;
  for (const name of STATE_NAMES) {
    if (name === "off") continue;
    const cue = STATE_CUES[name];
    const differences = [
      cue.icon !== base.icon,
      cue.word !== base.word,
      cue.border !== base.border,
      cue.ring !== base.ring,
      cue.skeleton !== base.skeleton,
    ].filter(Boolean).length;
    // on differs by icon and word; focus differs by its outline and by having no word
    assert.ok(differences >= 2, `${name} differs from off in only ${differences} cue(s)`);
  }
});

test("alarm, attention and unavailable always carry a word and an icon", () => {
  for (const name of ["alarm", "attention", "unavailable"] as const) {
    assert.ok(STATE_CUES[name].word !== null, `${name} needs a word`);
    assert.ok(STATE_CUES[name].icon !== null, `${name} needs an icon`);
  }
});

test("icons named by states exist in our own list", () => {
  for (const name of STATE_NAMES) {
    const icon = STATE_CUES[name].icon;
    if (icon !== null) assert.ok(ICON_NAMES.includes(icon), `${name}: ${icon}`);
  }
});

test("the tile draws the icons of the table", () => {
  for (const [name, icon] of Object.entries(STATE_ICONS))
    assert.equal(STATE_CUES[name as keyof typeof STATE_ICONS].icon, icon);
  assert.equal(Object.keys(STATE_ICONS).length, STATE_NAMES.length - 1);
});
