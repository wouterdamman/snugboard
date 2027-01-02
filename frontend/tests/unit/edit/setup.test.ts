// The questions of the setup (docs/contracts/2.2-setup.md), against a pretend integration. Invented ids.
import assert from "node:assert/strict";
import { test } from "node:test";
import { notNow } from "../../../src/app/not-now.ts";
import { SETTINGS_VERSION, setupOf } from "../../../src/data/settings.ts";
import { Editor } from "../../../src/edit/editor.ts";
import { withRoomHidden } from "../../../src/edit/layers.ts";
import { withListed } from "../../../src/edit/safety.ts";
import type { HomeSource, SettingsRoute, SetupOpen } from "../../../src/home/types.ts";
import { area, entity, snapshotOf } from "../data/support/snapshots.ts";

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

async function begin(
  server: ReturnType<typeof integration>,
  open: SetupOpen = "all",
  things?: readonly string[],
) {
  const source = { settings: server.route } as unknown as HomeSource;
  const page =
    things === undefined
      ? undefined
      : { home: snapshotOf({ entities: things.map((id) => entity(id, "off")) }) };
  const host = { source: () => source, redraw: () => undefined, page: page as never };
  const editor = new Editor(open, host, "setup");
  await editor.open();
  return editor;
}

test("each layer speaks for itself: a person who is done says nothing about the house", () => {
  const done = { setup_done: true };
  assert.equal(setupOf({}, {}, true), "all");
  assert.equal(setupOf({}, done, true), "house");
  assert.equal(setupOf(done, {}, true), "user");
  assert.equal(setupOf(done, done, true), null);
  // The house done is not the person done, and only an administrator is asked about the house.
  assert.equal(setupOf(done, {}, false), "user");
  assert.equal(setupOf({}, {}, false), "user");
  assert.equal(setupOf({}, done, false), null);
  for (const value of ["true", 1, null, {}, []])
    assert.equal(setupOf({ setup_done: value }, { setup_done: value }, true), "all");
});

test("first the person, then the house, and each question is kept in its own layer", async () => {
  const server = integration();
  const editor = await begin(server);
  assert.deepEqual([editor.question, editor.layer, ...editor.place], ["easy", "user", 1, 5]);
  editor.change((settings) => ({ ...settings, text_scale: 120 }));
  await editor.done();
  await rest();
  // Who stops here is asked again, and keeps the answer.
  assert.deepEqual(server.layers.user, { text_scale: 120 });
  assert.deepEqual([editor.question, editor.layer, ...editor.place], ["language", "user", 2, 5]);
  editor.change((settings) => ({ ...settings, language: "nl" }));
  await editor.done();
  await rest();
  assert.deepEqual(server.layers.user, { text_scale: 120, language: "nl", setup_done: true });
  assert.deepEqual([editor.question, editor.layer, ...editor.place], ["house", "house", 3, 5]);
  editor.change((settings) => ({ ...settings, theme: "grey" }));
  await editor.done();
  await rest();
  assert.deepEqual([editor.question, editor.layer, ...editor.place], ["rooms", "house", 4, 5]);
  editor.change((settings) => withRoomHidden(settings, {}, "attic", true));
  await editor.done();
  await rest();
  // The question about doors is still to come: the house is not set up yet.
  assert.deepEqual(server.layers.house, { theme: "grey", rooms: { attic: { hidden: true } } });
  assert.deepEqual([editor.question, editor.layer, ...editor.place], ["safety", "safety", 5, 5]);
  editor.change((settings) => withListed(settings, "deliberate", ["switch.gate"], true));
  await editor.done();
  await rest();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers, {
    safety: { deliberate: ["switch.gate"] },
    house: { theme: "grey", rooms: { attic: { hidden: true } }, setup_done: true },
    user: { text_scale: 120, language: "nl", setup_done: true },
  });
});

test("skipping one question keeps the answers before it, and answers nothing about doors", async () => {
  const server = integration({
    house: { theme: "white" },
    safety: { inside: ["binary_sensor.a"] },
  });
  const editor = await begin(server);
  editor.change((settings) => ({ ...settings, text_scale: 130 }));
  await editor.done();
  await rest();
  for (const question of ["language", "house", "rooms", "safety"]) {
    assert.equal(editor.question, question);
    editor.change((settings) => ({ ...settings, theme: "grey" }));
    assert.equal(server.layers.house.setup_done, undefined);
    await editor.skip();
    await rest();
  }
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers, {
    safety: { inside: ["binary_sensor.a"] },
    house: { theme: "white", setup_done: true },
    user: { text_scale: 130, setup_done: true },
  });
  assert.ok(!server.sent.includes("save_safety"));
});

test("the question about doors is only there when something could open one", async () => {
  for (const [things, total] of [
    [["light.a", "cover.b", "sensor.c"], 3],
    [["light.a", "switch.b"], 4],
    [["button.a"], 4],
    [["script.a"], 4],
    [[], 3],
  ] as const) {
    const editor = await begin(integration(), "all", things);
    assert.equal(editor.place[1], total, things.join());
  }
  // Without it the question about the house is the last one, and says that the house is done.
  const server = integration({ user: { setup_done: true } });
  const editor = await begin(server, "house", ["light.a"]);
  assert.deepEqual([editor.question, ...editor.place], ["house", 1, 1]);
  await editor.skip();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers.house, { setup_done: true });
});

test("the question about rooms is only there when there is a room", async () => {
  const source = { settings: integration().route } as unknown as HomeSource;
  for (const [areas, total] of [
    [[], 3],
    [[{ id: "attic" }], 4],
  ] as const) {
    const page = { home: snapshotOf({ areas: areas.map(({ id }) => area(id)) }) };
    const host = { source: () => source, redraw: () => undefined, page: page as never };
    const editor = new Editor("all", host, "setup");
    await editor.open();
    assert.equal(editor.place[1], total);
  }
});

test("who stopped halfway goes on with the house", async () => {
  const server = integration({ user: { setup_done: true } });
  const editor = await begin(server, "house");
  assert.deepEqual([editor.question, ...editor.place], ["house", 1, 3]);
});

test("that the house is done goes on top of what somebody else saved, or it says what is wrong", async () => {
  const server = integration({ user: { setup_done: true } });
  const editor = await begin(server, "house");
  await editor.done();
  await rest();
  await editor.done();
  await rest();
  server.layers.house = { theme: "white" };
  server.revisions.house += 5;
  await editor.skip();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers.house, { theme: "white", setup_done: true });

  const broken = integration({ user: { setup_done: true } });
  const other = await begin(broken, "house");
  await other.skip();
  await rest();
  await other.skip();
  await rest();
  const { send } = broken.route;
  (broken.route as { send: unknown }).send = (command: string, data: object) =>
    command === "save_house"
      ? Promise.reject({ code: "write_failed" })
      : send(command as "get", data);
  await other.skip();
  assert.deepEqual([other.phase, other.problem, other.question], ["editing", "failed", "safety"]);
  assert.equal(broken.layers.house.setup_done, undefined);
  await other.skip();
  assert.equal(other.phase, "closed");
});

test("when the settings cannot be saved, skip is the way out and not to the next question", async () => {
  const server = integration({}, { problem: "read_only" });
  const editor = await begin(server);
  assert.equal(editor.problem, "readOnly");
  await editor.skip();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.sent, ["get"]);
});

test("a person who is no administrator has two questions", async () => {
  const editor = await begin(integration(), "user");
  assert.deepEqual(editor.place, [1, 2]);
  await editor.done();
  await rest();
  assert.deepEqual([editor.question, ...editor.place], ["language", 2, 2]);
  await editor.done();
  assert.equal(editor.phase, "closed");
});

test("the setup once more, when nothing changes, sends nothing", async () => {
  const done = { setup_done: true };
  const server = integration({ house: done, user: done });
  const editor = await begin(server);
  for (const _question of [1, 2, 3, 4, 5]) {
    await editor.done();
    await rest();
  }
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.sent, ["get", "get", "get", "get", "get"]);
});

test("not now keeps every other setting, for the layers that were asked about", async () => {
  const server = integration({ house: { theme: "grey" } });
  assert.equal(await notNow(server.route, "all"), true);
  assert.deepEqual(server.layers, {
    safety: {},
    house: { theme: "grey", setup_done: true },
    user: { setup_done: true },
  });
  assert.equal(server.used.length, 1);
  const own = integration();
  assert.equal(await notNow(own.route, "user"), true);
  assert.deepEqual(own.layers.house, {});
  const house = integration();
  assert.equal(await notNow(house.route, "house"), true);
  assert.deepEqual([house.layers.house, house.layers.user], [{ setup_done: true }, {}]);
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
    assert.equal(await notNow(server.route, "all"), false, JSON.stringify(extra));
    assert.deepEqual(server.sent, ["get"], JSON.stringify(extra));
  }
  assert.equal(await notNow(undefined, "user"), false);
});

test("back shows the answer that was kept, and forward the one that was not kept yet", async () => {
  const server = integration();
  const editor = await begin(server);
  editor.back();
  assert.equal(editor.question, "easy", "there is nothing before the first question");

  editor.change((settings) => ({ ...settings, text_scale: 150 }));
  await editor.done();
  await rest();
  editor.fill((settings) => ({ ...settings, language: "en" }));
  await editor.done();
  await rest();
  editor.change((settings) => ({ ...settings, theme: "paper" }));
  editor.back();
  await rest();
  assert.equal(editor.question, "language");
  assert.equal(editor.settings.language, "en");
  editor.back();
  await rest();
  assert.equal(editor.question, "easy");
  assert.equal(editor.settings.text_scale, 150);
  assert.deepEqual(server.layers.house, {}, "going back saves nothing");

  await editor.done();
  await rest();
  await editor.done();
  await rest();
  assert.equal(editor.question, "house");
  assert.equal(editor.settings.theme, "paper");
  await editor.done();
  assert.equal(server.layers.house.theme, "paper");
});

test("an answer that was not kept goes on top of what somebody else saved in the meantime", async () => {
  const server = integration();
  const editor = await begin(server);
  await editor.done();
  await rest();
  editor.change((settings) => ({ ...settings, language: "nl" }));
  editor.back();
  await rest();
  server.layers.user = { theme: "paper" };
  server.revisions.user += 1;
  await editor.skip();
  await rest();
  assert.deepEqual(editor.settings, { theme: "paper", language: "nl" });
});

test("leaving asks only about what the person changed", async () => {
  const server = integration();
  const editor = await begin(server);
  await editor.done();
  await rest();
  editor.fill((settings) => ({ ...settings, language: "en" }));
  editor.leave();
  assert.equal(editor.phase, "closed", "what was filled in beforehand is not lost by leaving");
  assert.deepEqual(server.layers.user, {});
});

test("leaving keeps the answers of every question, and does not say that the setup is done", async () => {
  const server = integration();
  const editor = await begin(server);
  await editor.done();
  await rest();
  editor.change((settings) => ({ ...settings, language: "nl" }));
  editor.back();
  await rest();
  editor.change((settings) => ({ ...settings, text_scale: 150 }));
  editor.leave();
  assert.equal(editor.phase, "leaving");
  editor.stay();
  assert.equal(editor.phase, "editing");
  assert.equal(editor.settings.text_scale, 150);
  editor.leave();
  await editor.keep();
  await rest();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers.user, { text_scale: 150, language: "nl" });
});

test("throwing away saves nothing, and leaving with a refused answer stays on its question", async () => {
  const server = integration();
  let editor = await begin(server);
  editor.change((settings) => ({ ...settings, text_scale: 150 }));
  editor.leave();
  editor.discard();
  assert.equal(editor.phase, "closed");
  assert.deepEqual(server.layers.user, {});

  const refusing = {
    ...server,
    route: {
      ...server.route,
      send: (command: string, data?: object) =>
        command === "save_user"
          ? Promise.reject({ code: "write_failed" })
          : server.route.send(command as never, data),
    },
  };
  editor = await begin(refusing);
  editor.change((settings) => ({ ...settings, text_scale: 150 }));
  editor.leave();
  await editor.keep();
  assert.deepEqual([editor.phase, editor.problem], ["editing", "disk"]);
  assert.equal(editor.settings.text_scale, 150);
});

test("the files and the questions go back to the gear menu that they were opened from", async () => {
  const server = integration();
  const source = { settings: server.route } as unknown as HomeSource;
  const editor = new Editor("user", { source: () => source, redraw: () => undefined }, "gear");
  await editor.open();
  editor.setLayer("house");
  editor.visit("file");
  await rest();
  editor.leave();
  await rest();
  assert.deepEqual([editor.view, editor.layer, editor.phase], ["gear", "house", "editing"]);
  editor.setup("all");
  await editor.open();
  editor.leave();
  await rest();
  assert.deepEqual([editor.view, editor.layer, editor.question], ["gear", "user", null]);
  editor.leave();
  assert.equal(editor.phase, "closed");
});

test("back while the settings are still being read: a late answer takes nothing away", async () => {
  const server = integration();
  const slow: (() => void)[] = [];
  let hold = false;
  const route: SettingsRoute = {
    ...server.route,
    async send(command, data) {
      const answer = await server.route.send(command, data);
      if (hold && command === "get") await new Promise<void>((go) => slow.push(go));
      return answer;
    },
  };
  const editor = await begin({ ...server, route });
  await editor.done();
  await rest();
  editor.back();
  await rest();
  hold = true;
  await editor.done();
  await rest();
  editor.back();
  await rest();
  assert.equal(slow.length, 2);
  slow[1]?.();
  await rest();
  editor.change((settings) => ({ ...settings, text_scale: 150 }));
  slow[0]?.();
  await rest();
  assert.deepEqual([editor.question, editor.settings.text_scale], ["easy", 150]);
});

test("while an answer is on its way, back does nothing", async () => {
  const server = integration();
  const editor = await begin(server);
  await editor.done();
  await rest();
  assert.equal(editor.question, "language");
  let go = () => {};
  const wait = new Promise<void>((done) => {
    go = done;
  });
  const { send } = server.route;
  server.route.send = async (command, data) => {
    if (command.startsWith("save_")) await wait;
    return send(command, data);
  };
  editor.change((settings) => ({ ...settings, language: "nl" }));
  const saved = editor.done();
  await rest();
  assert.equal(editor.phase, "saving");
  editor.back();
  assert.deepEqual([editor.question, editor.phase], ["language", "saving"]);
  go();
  await saved;
  await rest();
  assert.equal(editor.question, "house");
  assert.equal(server.layers.user.language, "nl");
});

test("out of the questions has another name than one question back", async () => {
  const editor = await begin(integration());
  assert.equal(editor.way("en")?.word, "Leave the questions");
  assert.equal(editor.way("nl")?.word, "Stoppen met de vragen");
  const host = { source: () => undefined, redraw: () => undefined, page: undefined as never };
  assert.equal(new Editor("user", host, "gear").way("nl")?.word, "Terug");
});
