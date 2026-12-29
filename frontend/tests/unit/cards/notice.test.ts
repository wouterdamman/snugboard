// The five shared states and the name element (contract 1.3, sections 6 and 9).
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOTICE_ICONS, NOTICES, noticeOf, renderNotice } from "../../../src/cards/base/notice.ts";
import { nameStyles, renderName } from "../../../src/cards/base/text.ts";
import type { HomeSnapshot } from "../../../src/home/types.ts";
import { en } from "../../../src/i18n/en.ts";
import { nl } from "../../../src/i18n/nl.ts";
import { ICON_NAMES } from "../../../src/icons/icons.ts";
import { snapshotOf } from "../data/support/snapshots.ts";

const live = snapshotOf();
const home = (over: Partial<HomeSnapshot>): HomeSnapshot => ({ ...live, ...over });

test("nothing to say when the data is live and the item reports", () => {
  assert.equal(noticeOf({ home: live }), null);
  assert.equal(noticeOf({ home: live, item: { report: "live" } }), null);
});

test("each notice, in its place", () => {
  assert.equal(noticeOf({ home: undefined }), "loading");
  assert.equal(noticeOf({ home: null }), "loading");
  assert.equal(noticeOf({ home: home({ freshness: "loading" }) }), "loading");
  assert.equal(noticeOf({ home: home({ connection: "offline", freshness: "stale" }) }), "offline");
  assert.equal(
    noticeOf({ home: home({ freshness: "stale", connection: "reconnecting" }) }),
    "stale",
  );
  assert.equal(noticeOf({ home: home({ freshness: "stale" }) }), "stale");
  assert.equal(noticeOf({ home: live, item: { report: "silent" } }), "silent");
  assert.equal(noticeOf({ home: live, item: { report: "missing" } }), "silent");
  assert.equal(noticeOf({ home: live, empty: true }), "empty");
});

test("a connection that is not up is never shown as live, whatever the freshness says", () => {
  assert.equal(noticeOf({ home: home({ connection: "reconnecting" }) }), "stale");
  assert.equal(noticeOf({ home: home({ connection: "offline" }) }), "offline");
});

test("the order is loading, offline, old data, silent, empty", () => {
  const silent = { report: "silent" } as const;
  assert.equal(
    noticeOf({
      home: home({ freshness: "loading", connection: "offline" }),
      item: silent,
      empty: true,
    }),
    "loading",
  );
  assert.equal(
    noticeOf({
      home: home({ connection: "offline", freshness: "stale" }),
      item: silent,
      empty: true,
    }),
    "offline",
  );
  assert.equal(
    noticeOf({ home: home({ freshness: "stale" }), item: silent, empty: true }),
    "stale",
  );
  assert.equal(noticeOf({ home: live, item: silent, empty: true }), "silent");
});

test("an item that is silent or missing is never fine, in any freshness that shows data", () => {
  for (const report of ["silent", "missing"] as const) {
    for (const freshness of ["live", "stale"] as const) {
      assert.notEqual(
        noticeOf({ home: home({ freshness }), item: { report } }),
        null,
        `${report} ${freshness}`,
      );
    }
  }
});

test("every notice has an icon and a word of its own, in both languages", () => {
  assert.deepEqual([...NOTICES].sort(), Object.keys(NOTICE_ICONS).sort());
  assert.equal(new Set(Object.values(NOTICE_ICONS)).size, NOTICES.length, "no two icons alike");
  for (const notice of NOTICES) {
    assert.ok(ICON_NAMES.includes(NOTICE_ICONS[notice]), notice);
    for (const messages of [en, nl]) assert.ok(messages.notice[notice].length > 0);
  }
  assert.equal(
    new Set(NOTICES.map((n) => en.notice[n])).size,
    NOTICES.length,
    "no two words alike",
  );
  assert.equal(new Set(NOTICES.map((n) => nl.notice[n])).size, NOTICES.length);
});

test("renderNotice puts the word in as text, with the notice name as data of ours", () => {
  for (const notice of NOTICES) {
    const result = renderNotice(notice, "nl");
    assert.ok(result.values.includes(notice));
    assert.ok(result.values.includes(nl.notice[notice]));
  }
  assert.ok(
    renderNotice("silent", "fr").values.includes(en.notice.silent),
    "other languages: English",
  );
});

test("renderName cleans the name and puts it in as text, in an element of its own", () => {
  const cases: [unknown, string][] = [
    ["Kitchen", "Kitchen"],
    ["  Kitchen \n\t light ", "Kitchen light"],
    ["Lock\u202e dekcol", "Lock dekcol"],
    ["a\u200bb", "ab"],
    ["<img src=x onerror=1>", "<img src=x onerror=1>"],
    ["x".repeat(10_000), "x".repeat(80)],
    ["\u202e\u200b", "Fallback"],
    ["", "Fallback"],
    [null, "Fallback"],
    [undefined, "Fallback"],
    [42, "Fallback"],
    [{ toString: () => "Kitchen" }, "Fallback"],
  ];
  for (const [name, shown] of cases) {
    const result = renderName(name, "Fallback");
    assert.deepEqual(result.values, [shown], String(name).slice(0, 20));
    assert.match(result.strings.join(""), /class="sb-name" dir="auto"/);
  }
  assert.match(String(nameStyles.cssText), /unicode-bidi:\s*isolate/);
});

test("a name that looks like a state stays a name: the state is never part of it", () => {
  const result = renderName("All doors locked", "Fallback");
  assert.deepEqual(result.values, ["All doors locked"]);
  // the template of the name has one dynamic part and no word of ours around it
  assert.equal(
    result.strings
      .join("")
      .replace(/<[^>]+>/g, "")
      .trim(),
    "",
  );
});
