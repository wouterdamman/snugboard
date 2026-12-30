// The questions of the setup (docs/contracts/2.2-setup.md), against a pretend integration. Invented ids.
import assert from "node:assert/strict";
import { test } from "node:test";
import { notNow } from "../../../src/app/not-now.ts";
import { SETTINGS_VERSION, setupOf } from "../../../src/data/settings.ts";
import { Editor } from "../../../src/edit/editor.ts";
import { withListed } from "../../../src/edit/safety.ts";
import type { HomeSource, SettingsRoute } from "../../../src/home/types.ts";

type Settings = Record<string, unknown>;
type Part = "house" | "user" | "safety";

function integration(start: Partial<Record<Part, Settings>> = {}, extra: Settings = {}) {
  const layers: Record<Part, Settings> = { house: {}, user: {}, safety: {}, ...start };
  const revisions: Record<Part, number> = { house: 1, user: 2, safety: 3 };
  const sent: string[] = [];
  const used: unknown[] = [];
  const route: SettingsRoute = {
    async send(command, data) {
      sent.push(command);
      if (command === "get")
        return {
          version: SETTINGS_VERSION,
          revisions: { ...revisions },
          ...layers,
          may_save_house: true,
          problem: null,
          ...extra,
        };
      const part = command.slice(5) as Part;
      const { settings, base_revision } = data as { settings: Settings; base_revision: number };
      if (base_revision !== revisions[part]) throw { code: "conflict" };
      layers[part] = settings;
      revisions[part] += 1;
      return { version: SETTINGS_VERSION, revision: revisions[part] };
    },
    use: (answer) => void used.push(answer),
  };
  return { layers, revisions, sent, used, route };
}
/** The next question is read without anybody waiting for it. */
const rest = () => new Promise((done) => setTimeout(done, 0));

async function begin(server: ReturnType<typeof integration>, layer: Part = "safety") {
  const source = { settings: server.route } as unknown as HomeSource;
  const editor = new Editor(layer, { source: () => source, redraw: () => undefined }, "setup");
  await editor.open();
  return editor;
}

test("each layer speaks for itself: a person who is done says nothing about the house", () => {
  const done = { setup_done: true };
  assert.equal(setupOf({}, {}, true), "safety");
  assert.equal(setupOf({}, done, true), "safety");
  assert.equal(setupOf(done, {}, true), "user");
  assert.equal(setupOf(done, done, true), null);
  // The house done is not the person done, and only an administrator is asked about the house.
  assert.equal(setupOf(done, {}, false), "user");
  assert.equal(setupOf({}, {}, false), "user");
  assert.equal(setupOf({}, done, false), null);
  for (const value of ["true", 1, null, {}, []])
    assert.equal(setupOf({ setup_done: value }, { setup_done: value }, true), "safety");
});

test("the three questions follow each other, and each is kept in its own layer", async () => {
  const server = integration();
  const editor = await begin(server);
  assert.deepEqual([editor.layer, ...editor.place], ["safety", 1, 3]);
  editor.change((settings) => withListed(settings, "deliberate", ["switch.gate"], true));
  await editor.done();
  await rest();
  assert.deepEqual([editor.layer, ...editor.place, editor.phase], ["house", 2, 3, "editing"]);
  editor.change((settings) => ({ ...settings, theme: "grey" }));
  await editor.done();
  await rest();
  assert.deepEqual([editor.layer, ...editor.place], ["user", 3, 3]);
  editor.change((settings) => ({ ...settings, text_scale: 120 }));
  await editor.done();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers, {
    safety: { deliberate: ["switch.gate"] },
    house: { theme: "grey", setup_done: true },
    user: { text_scale: 120, setup_done: true },
  });
});

test("skipping keeps what was there, says so in the two layers, and answers nothing about doors", async () => {
  const server = integration({
    house: { theme: "white" },
    safety: { inside: ["binary_sensor.a"] },
  });
  const editor = await begin(server);
  for (const _question of [1, 2, 3]) {
    editor.change((settings) => ({ ...settings, theme: "grey" }));
    await editor.skip();
    await rest();
  }
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers, {
    safety: { inside: ["binary_sensor.a"] },
    house: { theme: "white", setup_done: true },
    user: { setup_done: true },
  });
  assert.ok(!server.sent.includes("save_safety"));
});

test("when the settings cannot be saved, skip is the way out and not to the next question", async () => {
  const server = integration({}, { problem: "read_only" });
  const editor = await begin(server);
  assert.equal(editor.problem, "readOnly");
  await editor.skip();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.sent, ["get"]);
});

test("a person who is no administrator has one question", async () => {
  const editor = await begin(integration(), "user");
  assert.deepEqual(editor.place, [1, 1]);
  await editor.done();
  assert.equal(editor.phase, "closed");
});

test("the setup once more, when nothing changes, sends nothing", async () => {
  const done = { setup_done: true };
  const server = integration({ house: done, user: done });
  const editor = await begin(server);
  for (const _question of [1, 2, 3]) {
    await editor.done();
    await rest();
  }
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.sent, ["get", "get", "get"]);
});

test("not now keeps every other setting, for the layers that were asked about", async () => {
  const server = integration({ house: { theme: "grey" } });
  assert.equal(await notNow(server.route, "safety"), true);
  assert.deepEqual(server.layers, {
    safety: {},
    house: { theme: "grey", setup_done: true },
    user: { setup_done: true },
  });
  assert.equal(server.used.length, 1);
  const own = integration();
  assert.equal(await notNow(own.route, "user"), true);
  assert.deepEqual(own.layers.house, {});
});

test("not now saves nothing on top of settings that it could not read", async () => {
  for (const extra of [
    { problem: "read_only" },
    { version: 3 },
    { house: null },
    { house: "x" },
    { revisions: null },
  ]) {
    const server = integration({}, extra);
    assert.equal(await notNow(server.route, "safety"), false, JSON.stringify(extra));
    assert.deepEqual(server.sent, ["get"], JSON.stringify(extra));
  }
  assert.equal(await notNow(undefined, "user"), false);
});
