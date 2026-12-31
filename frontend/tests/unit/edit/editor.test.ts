// One person who changes the settings (docs/contracts/2.3a-edit-base.md, section 3), against an
// integration that a test holds in its hand. Invented ids.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SETTINGS_VERSION } from "../../../src/data/settings.ts";
import { type EditHost, Editor, type EditProblem } from "../../../src/edit/editor.ts";
import { withRoomHidden, withRoomsOrder } from "../../../src/edit/layers.ts";
import { HomeSourceError } from "../../../src/home/errors.ts";
import type { HomeSource, SettingsLayer } from "../../../src/home/types.ts";
import { snapshotOf } from "../data/support/snapshots.ts";

type Settings = Record<string, unknown>;

/** The integration: revisions like the real one, and a place where a test can go wrong. */
function integration(house: Settings = {}, user: Settings = {}) {
  const layers: Record<SettingsLayer, Settings> = { house, user };
  const revisions = { house: 4, user: 7, safety: 0 };
  const it = {
    layers,
    revisions,
    sent: [] as string[],
    used: [] as unknown[],
    extra: { problem: null, may_save_house: true } as Settings,
    /** Runs before the command is carried out. Throw to refuse it. */
    before: (_command: string): void => undefined,
    /** Runs after it was carried out: throw to lose the answer. */
    after: (_command: string): void => undefined,
    write(layer: SettingsLayer, settings: Settings) {
      layers[layer] = settings;
      revisions[layer] += 1;
    },
  };
  const source = {
    settings: {
      async send(command: string, data?: { settings: Settings; base_revision: number }) {
        it.sent.push(command);
        await Promise.resolve();
        it.before(command);
        if (command === "get") {
          it.after(command);
          return { version: SETTINGS_VERSION, revisions: { ...revisions }, ...layers, ...it.extra };
        }
        const layer = command === "save_house" ? "house" : "user";
        if (data?.base_revision !== revisions[layer]) throw { code: "conflict", message: "x" };
        it.write(layer, data.settings);
        it.after(command);
        return { version: SETTINGS_VERSION, revision: revisions[layer], not_applied: [] };
      },
      use: (answer: unknown) => it.used.push(answer),
    },
  } as unknown as HomeSource;
  return { ...it, it, source };
}

async function start(layer: SettingsLayer, house?: Settings, user?: Settings) {
  const server = integration(house, user);
  let draws = 0;
  const host: EditHost = { source: () => server.source, redraw: () => (draws += 1) };
  const editor = new Editor(layer, host);
  await editor.open();
  return { editor, server: server.it, source: server.source, draws: () => draws };
}
const hide = (editor: Editor, id: string) =>
  editor.change((settings, below) => withRoomHidden(settings, below, id, true));

test("nothing is sent before done, and then one layer with the revision that was read", async () => {
  const { editor, server } = await start("user", { rooms_order: ["a"] });
  hide(editor, "b");
  editor.change((settings) => withRoomsOrder(settings, ["c"]));
  assert.deepEqual(server.sent, ["get"]);
  assert.deepEqual(server.layers.user, {});
  await editor.done();
  assert.deepEqual(server.sent, ["get", "save_user"]);
  assert.deepEqual(server.layers.user, { rooms: { b: { hidden: true } }, rooms_order: ["c"] });
  assert.deepEqual(server.layers.house, { rooms_order: ["a"] });
  assert.equal(editor.phase, "closed");
});

test("a save shows at once: the source gets the new layer with its new revision", async () => {
  const { editor, server } = await start("house", {}, { rooms_order: ["mine"] });
  hide(editor, "b");
  await editor.done();
  assert.deepEqual(server.used, [
    {
      version: SETTINGS_VERSION,
      revisions: { house: 5, user: 7, safety: 0 },
      house: { rooms: { b: { hidden: true } } },
      user: { rooms_order: ["mine"] },
      // The integration did not say it: that is not an empty list.
      safety: null,
      safety_problem: null,
      safety_copy_from: null,
    },
  ]);
});

test("cancel forgets the draft and sends nothing, and so does done without a change", async () => {
  for (const end of ["cancel", "done"] as const) {
    const { editor, server } = await start("user");
    if (end === "cancel") hide(editor, "b");
    await editor[end]();
    assert.equal(editor.phase, "closed");
    assert.deepEqual(server.sent, ["get"]);
    assert.deepEqual(server.used, []);
    // Over is over.
    hide(editor, "c");
    await editor.done();
    assert.deepEqual(server.sent, ["get"]);
  }
});

test("a change that is taken back is no change", async () => {
  const { editor, server } = await start("user");
  hide(editor, "b");
  assert.ok(editor.dirty);
  editor.change((settings, below) => withRoomHidden(settings, below, "b", false));
  assert.ok(!editor.dirty);
  await editor.done();
  assert.deepEqual(server.sent, ["get"]);
});

test("the preview is the draft on top of the house, or the house alone for everybody", async () => {
  const home = snapshotOf({});
  const mine = await start("user", { rooms: { a: { hidden: true } } }, { rooms_order: ["u"] });
  hide(mine.editor, "b");
  const shown = mine.editor.preview(home);
  assert.deepEqual([...(shown.settings?.hiddenRooms ?? [])], ["a", "b"]);
  assert.deepEqual(shown.settings?.roomsOrder, ["u"]);
  // The model is kept per snapshot, so the same draft must give the same object.
  assert.equal(mine.editor.preview(home), shown);
  hide(mine.editor, "c");
  assert.notEqual(mine.editor.preview(home), shown);

  const all = await start("house", { rooms: { a: { hidden: true } } }, { rooms_order: ["u"] });
  assert.deepEqual(all.editor.preview(home).settings?.roomsOrder, []);
});

test("while the settings are read the page stays as it was", () => {
  const home = snapshotOf({});
  const server = integration();
  const editor = new Editor("user", { source: () => server.source, redraw: () => undefined });
  void editor.open();
  hide(editor, "a");
  assert.equal(editor.preview(home), home);
  assert.deepEqual(editor.settings, {});
});

test("somebody else saved first: nothing is lost, and the person looks before it is saved", async () => {
  const { editor, server } = await start("house", { rooms_order: ["a"] });
  hide(editor, "b");
  server.write("house", { rooms_order: ["z"] });
  await editor.done();
  assert.equal(editor.phase, "editing");
  assert.equal(editor.problem, "conflict");
  assert.deepEqual(server.layers.house, { rooms_order: ["z"] });
  assert.deepEqual(editor.settings, { rooms_order: ["z"], rooms: { b: { hidden: true } } });
  await editor.done();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers.house, { rooms_order: ["z"], rooms: { b: { hidden: true } } });
});

test("a cancel after a conflict leaves what the other person saved", async () => {
  const { editor, server } = await start("house");
  hide(editor, "b");
  server.write("house", { rooms_order: ["z"] });
  await editor.done();
  editor.cancel();
  assert.deepEqual(server.layers.house, { rooms_order: ["z"] });
});

test("another person who saved exactly the same is no conflict", async () => {
  const { editor, server } = await start("house");
  hide(editor, "b");
  server.write("house", { rooms: { b: { hidden: true } } });
  await editor.done();
  assert.equal(editor.phase, "closed");
  assert.equal(server.revisions.house, 5);
  assert.equal((server.used[0] as { revisions: { house: number } }).revisions.house, 5);
});

for (const [name, lost] of [
  ["our own time limit", new HomeSourceError("no_answer", "x")],
  ["a lost connection", { type: "result", success: false, error: { code: 3, message: "lost" } }],
  ["a page that was built again", new HomeSourceError("aborted", "x")],
] as const) {
  test(`no answer (${name}): it was saved after all, and that is found out`, async () => {
    const { editor, server } = await start("user");
    hide(editor, "b");
    server.after = (command) => {
      if (command === "save_user") throw lost;
    };
    await editor.done();
    assert.equal(editor.phase, "closed");
    assert.equal(server.revisions.user, 8);
    assert.equal(server.used.length, 1);
  });

  test(`no answer (${name}) and no connection: it says that it does not know`, async () => {
    const { editor, server } = await start("user");
    hide(editor, "b");
    server.after = () => {
      throw lost;
    };
    await editor.done();
    assert.deepEqual([editor.phase, editor.problem], ["editing", "unsure"]);
    // Trying again never saves twice: the old revision is refused, and what is stored is ours.
    server.after = () => undefined;
    await editor.done();
    assert.equal(editor.phase, "closed");
    assert.equal(server.revisions.user, 8);
  });
}

test("no answer and it was not saved: it says that it does not know, and trying again saves", async () => {
  const { editor, server } = await start("user");
  hide(editor, "b");
  server.before = (command) => {
    if (command === "save_user") throw new HomeSourceError("no_answer", "x");
  };
  await editor.done();
  assert.deepEqual([editor.phase, editor.problem], ["editing", "unsure"]);
  server.before = () => undefined;
  await editor.done();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers.user, { rooms: { b: { hidden: true } } });
});

const REFUSED: readonly [unknown, EditProblem][] = [
  [new HomeSourceError("not_connected", "x"), "offline"],
  [{ code: "too_fast" }, "tooFast"],
  [{ code: "read_only" }, "readOnly"],
  [{ code: "write_failed" }, "disk"],
  [{ code: "unauthorized" }, "notAllowed"],
  [{ code: "invalid_settings", errors: [{ path: "/x" }] }, "refused"],
  [{ code: "invalid_format" }, "outdated"],
  [{ code: "unknown_command" }, "outdated"],
  [{ code: "not_loaded" }, "failed"],
  [{ code: "__proto__" }, "failed"],
  [{ code: { conflict: 1 } }, "failed"],
  [new Error("x"), "failed"],
  [undefined, "failed"],
  ["conflict", "failed"],
];
for (const [error, problem] of REFUSED) {
  test(`a refused save keeps the draft and says why: ${problem} for ${JSON.stringify(error)}`, async () => {
    const { editor, server } = await start("user");
    hide(editor, "b");
    server.before = () => {
      throw error;
    };
    await editor.done();
    assert.deepEqual([editor.phase, editor.problem], ["editing", problem]);
    assert.deepEqual(editor.settings, { rooms: { b: { hidden: true } } });
    // The next change takes nothing away, and a save that works closes it.
    server.before = () => undefined;
    await editor.done();
    assert.equal(editor.phase, "closed");
  });
}

test("reading: what makes it impossible to change something, and trying again", async () => {
  for (const [layer, extra, problem] of [
    ["user", { version: SETTINGS_VERSION + 1 }, "outdated"],
    ["user", { version: "2" }, "outdated"],
    ["user", { problem: "newer" }, "readOnly"],
    ["user", { problem: "something new" }, "readOnly"],
    ["user", { house: [] }, "failed"],
    ["user", { user: null }, "failed"],
    ["user", { revisions: "x" }, "failed"],
    ["house", { may_save_house: false }, "notAllowed"],
    ["house", { may_save_house: "yes" }, "notAllowed"],
  ] as const) {
    const server = integration();
    server.it.extra = { ...server.it.extra, ...extra };
    const editor = new Editor(layer, { source: () => server.source, redraw: () => undefined });
    await editor.open();
    assert.deepEqual([editor.phase, editor.problem], ["opening", problem], JSON.stringify(extra));
    await editor.done();
    assert.deepEqual(server.it.sent, ["get"]);
    server.it.extra = { problem: null, may_save_house: true };
    await editor.open();
    assert.deepEqual([editor.phase, editor.problem], ["editing", null]);
  }
});

test("a source without settings, or no source at all, is no connection", async () => {
  for (const source of [undefined, {} as HomeSource]) {
    const editor = new Editor("user", { source: () => source, redraw: () => undefined });
    await editor.open();
    assert.deepEqual([editor.phase, editor.problem], ["opening", "offline"]);
  }
});

test("cancel while the settings are read: a late answer opens nothing", async () => {
  const server = integration();
  const editor = new Editor("user", { source: () => server.source, redraw: () => undefined });
  const opening = editor.open();
  editor.cancel();
  await opening;
  assert.equal(editor.phase, "closed");
});

test("while it saves nothing can be changed or cancelled, and a second done does nothing", async () => {
  const { editor, server } = await start("user");
  hide(editor, "b");
  const saving = editor.done();
  assert.equal(editor.phase, "saving");
  editor.cancel();
  hide(editor, "c");
  editor.setLayer("house");
  await Promise.all([saving, editor.done()]);
  assert.deepEqual(server.sent, ["get", "save_user"]);
  assert.deepEqual(server.layers.user, { rooms: { b: { hidden: true } } });
});

test("from me to everybody: the same changes on the other layer, and my own stays as it was", async () => {
  const { editor, server } = await start(
    "user",
    { rooms_order: ["h"] },
    { rooms: { own: { hidden: true } } },
  );
  hide(editor, "b");
  editor.setLayer("house");
  assert.equal(editor.layer, "house");
  assert.deepEqual(editor.settings, { rooms_order: ["h"], rooms: { b: { hidden: true } } });
  // And back again: nothing was lost.
  editor.setLayer("user");
  assert.deepEqual(editor.settings, { rooms: { own: { hidden: true }, b: { hidden: true } } });
  editor.setLayer("house");
  await editor.done();
  assert.deepEqual(server.sent, ["get", "save_house"]);
  assert.deepEqual(server.layers.user, { rooms: { own: { hidden: true } } });
});

test("who may not change the house cannot choose everybody", async () => {
  const server = integration();
  server.it.extra = { problem: null, may_save_house: false };
  const editor = new Editor("user", { source: () => server.source, redraw: () => undefined });
  await editor.open();
  assert.ok(!editor.mayEditHouse);
  editor.setLayer("house");
  assert.equal(editor.layer, "user");
});

test("the panel is built again: the draft goes on with the new source, also in the middle of a save", async () => {
  const { editor, server, source } = await start("user");
  hide(editor, "b");
  let draws = 0;
  editor.attach({ source: () => source, redraw: () => (draws += 1) });
  assert.deepEqual(editor.settings, { rooms: { b: { hidden: true } } });
  await editor.done();
  assert.ok(draws > 0);
  assert.deepEqual(server.layers.user, { rooms: { b: { hidden: true } } });
});

test("how a person reads stays theirs, except where the look for everybody is chosen", async () => {
  const home = snapshotOf({});
  const own = { text_scale: 200, high_contrast: true, theme: "white" };
  const { editor } = await start("house", { theme: "grey" }, own);
  const look = () => editor.preview(home).settings?.look;
  const draft = (settings: Settings) => editor.change(() => settings);
  draft({ theme: "pastel" });
  // The pencil is about rooms: the whole look stays.
  assert.equal(look()?.textScale, 2);
  assert.equal(look()?.wishes, "high_contrast");
  assert.equal(look()?.theme, "white");
  // A question of the setup and a file show the colours of the draft.
  for (const view of ["setup", "file"] as const) {
    editor.view = view;
    draft({ theme: "pastel", text_scale: 80, extra_labels: true });
    assert.deepEqual(
      [look()?.theme, look()?.textScale, look()?.wishes, editor.everybodysLook],
      ["pastel", 2, "high_contrast", false],
      view,
    );
  }
  // The gear is there to see all of it.
  editor.view = "gear";
  draft({ theme: "pastel", text_scale: 80 });
  assert.deepEqual(
    [look()?.theme, look()?.textScale, look()?.wishes, editor.everybodysLook],
    ["pastel", 0.8, "", true],
  );
});

test("the safety settings change nothing about the home on the screen", async () => {
  const home = snapshotOf({});
  const { source } = integration({}, {});
  const editor = new Editor("safety", { source: () => source, redraw: () => undefined }, "safety");
  editor.phase = "editing";
  assert.equal(editor.preview(home), home);
});
