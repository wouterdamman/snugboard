// The size of what a page fetches before it can draw, from the esbuild metafile: the entry and
// every file that it imports directly, but not what it fetches on demand. The speed test says how
// long that takes; this says it earlier and without the noise of a shared machine.

import { PART_ENTRIES, WORD_ENTRIES } from "./build-lib.mjs";

// Placeholders, Wouter decides: the sizes of 2026-12-29 plus about 5 %. Raise a limit only on purpose, in
// the pull request that needs it, with the reason.
export const LIMITS = {
  /** The first load of the panel of Home Assistant: its file and what that imports (111.7 kB with 1.10: which file holds which card, a cross-check of the time of Home Assistant, what belongs in a room, and where its temperature comes from). 2.2 kB more since 2.3a, and `restFileBytes` 2.1 kB less: the code that keeps every room on its own tile when the order changes moved from the other pages to the first load. 0.8 kB more so that the home takes no press just after rooms changed places, and gives the focus back. It holds the frame, the navigation, the home page and the state of every safety item. */
  // 0.1 kB more: the music sign of Media in the bar, as in the sketch that Wouter chose (decision 0056).
  // 0.1 kB more: the page Energy with its sign, and the rule that Lamps leaves the bar of a phone (decision 0059). Before
  // that 0.9 kB went out: reading the answer of a history, and the lines of Home that few homes have.
  panelBytes: 116_700,
  /** What every page but the home fetches after the first load: the pages, the small cards, the icons and the words of one language, the longest (65.9 kB with the words of one language in place of two, and without the indentation of the pages; 74.2 kB before). 2 kB more with 2.5a: a page shows the order and the things that somebody chose, and the code that opens the history of a card moved here from the first load. 0.6 kB more: the sign for a silent thing moved here from the first load, and Security says when the safety settings are lost. 0.5 kB more with 3.2: the text of a date with a time moved here from the first load, which got the check whether a module is on in its place. 0.9 kB more: what starts an action of a card moved here from the first load. 0.5 kB more with 3.3a: the questions of scripts, scenes, buttons and automations. 3.4 kB more: a line that operates something has the sign of Now and the switch of the gear menu, which both moved here, and its own height (decision 0048). */
  // 0.5 kB more: a heating, a speaker, a garage door and blinds have a short form on Home (decision 0056).
  restFileBytes: 77_500,
  /** The same with the files of all the other cards (113.4 kB). A page fetches only the ones that it shows. 2 kB more for the same reason. 0.2 kB more: the start of an action, too. 8.3 kB more with 3.3a: as above, and the card of a control, which only a page that has one fetches. */
  // 2.5 kB more: the rows of a choice on a control (decision 0048).
  // 2 kB more: that choice is an element of its own now, which the remote of a TV has too (contract 3.3b), and the
  // card of a media player has the button that opens it.
  // 6.9 kB more: 3.4 of the other pages, and 3.5 for a control: the signs of its kinds and one shape for a value.
  // 1.7 kB more: the short forms of those cards (decision 0056).
  // 0.5 kB more: the heating and the speaker on Home in fewer lines, so that a wall tablet has room to spare.
  // 0.6 kB more: a media player is the base of the card of a group too (contract 3.3c).
  // 0.1 kB more: a choice of a few options can be buttons (contract 3.3d).
  allFileBytes: 144_000,
  /** The page with the remote of a TV, on top of the other pages (contract 3.3b): its keys, its words in two languages, the lists of names and the choice of a source. Only a home that chose a TV fetches it. */
  // 0.3 kB more: the button of the remote is shared with the Media page (contract 3.3c).
  remoteBytes: 18_200,
  /** The Media page, on top of the other pages (contract 3.3c): the card of a media player and of a group, the volume of a group, the words in two languages. Only a home that turned Media on fetches it. */
  // 2.1 kB more: the square cover with what plays beside it, the small card in two lines, and the widths of a large screen.
  // 0.1 kB more: the same buttons, in a file that it has too.
  speakerBytes: 40_900,
  /** The Energy page, on top of the other pages (contract 3.3d). Only a home that turned Energy on fetches it. */
  // 0.1 kB more: a tablet at rest shares files with it, so there are more, smaller files.
  energyBytes: 60_600,
  /** A tablet on the wall at rest (contract 3.3e), on top of Home with modules. Only a device on which somebody turned it on fetches it. */
  wallBytes: 14_500,
  /** Its choices in the gear menu, on top of that menu. */
  wallChoiceBytes: 7_000,
  /** What Home fetches on top of the card of a media player, when a speaker that can play along stands among its controls (contract 3.3c): the slider of the group and its sums, and the check of who may join. About 3 kB of it Home has already. */
  groupBytes: 14_400,
  /** The edit mode, fetched when somebody starts to change the dashboard: the pencil on the home, the editor, the bar, the words of the pencil and the gear menu, and the code that fetches the other screens. The gear menu was in it until 2.2 (41 kB with our own colour picker): now who moves rooms does not download it. Only who edits downloads any of this. */
  // 0.4 kB more: a person keeps their own text size and contrast while they change something for everybody.
  // 1.3 kB more: the setup goes from the person to the house (decision 0042), a layer can have two
  // questions, and the house counts as set up only after its last one.
  // 0.3 kB more: safety settings that came back from a copy are saved without a change too.
  // 6 kB more: a way back in the setup and out of every screen, which asks about what is not kept yet,
  // and the words of the fonts (decision 0043).
  // 0.1 kB more: a name of its own for the arrow that leaves the setup.
  // 0.6 kB more: the page "Extras" (contract 3.2) has its title, its words in the gear menu and its place here.
  // 1.3 kB more: the bar stands inside a question of the setup too, the page around it hands over its title
  // and its bar, and each thing that makes reading easier has its explanation (decision 0046).
  // 0.5 kB more: an alarm is in sight in the bar, on every page where somebody changes something (contract 3.3e).
  editFileBytes: 43_200,
  /** Screens of the edit mode in a file of their own, on top of the edit mode, with the words of one language. */
  editPageBytes: {
    /** The gear menu with our own colour picker (contract 2.3b, decision 0038), without its words: those are with the edit mode. */
    // 1.1 kB more: the choice of a font, with its name in that font (decision 0043). The fonts are files of their own.
    // 0.1 kB more: the button of the page "Extras".
    // 4.4 kB more: choices are equal pictures, rows with a round mark and rows with a switch (decision 0046).
    // 0.6 kB more: five sizes of text, in as many columns as every word fits in (decision 0046).
    gear: 23_400,
    /** The safety settings (contract 2.5b). An administrator opens them a few times in the life of a house. */
    // 0.5 kB more for the last question of the setup: switches first, the rest folded away (decision 0041).
    // 1 kB more: what to do after the settings were damaged, and what an old state does not say.
    // 0.7 kB more: which copy they came from, a calm question after they were lost, and what each thing is.
    // 0.1 kB more: the list of what need not ask (contract 3.3a).
    // 0.2 kB more: its list has switches in the setup (decision 0046).
    // 0.6 kB more: both of the points above, and the rows are styles that other pages have too.
    safety: 20_100,
    /** The questions of the setup about the house and the person (contract 2.2): 2.8 kB, and the file of the gear menu, because a question is a part of that. The last question is the page of the safety settings. */
    // 0.7 kB more: the language is a question of its own (decision 0042).
    // 1.7 kB more: the choice of a font, and what the warnings about safety settings need.
    // 9.9 kB more: the questions are a card of their own with a small Home beside it, and share the
    // pictures, the rows and the switches of the gear menu (decision 0046).
    // 0.7 kB more with the same file: the sizes of text.
    setup: 32_600,
    /** Settings in a file and back (contract 2.7b): 16.1 kB, of which about 7 kB is what other screens have too (the styles of a choice, the tile and the grid of the example). Somebody opens it to make a copy or to move. */
    // 0.2 kB more: the tile of the example knows a control (contract 3.3a).
    file: 17_200,
    /** The page "Extras" (contract 3.2): 15 kB with its words. The rest is what Home has already when a module is on, 28 kB for the block and the texts of states, and the list and the folds of the safety settings. 2 kB more: the exact states of each kind of thing, and what is said about one that will not match. 5 kB more: the controls on Home, with the list of what can be one, and what Home says when a file of theirs does not come (contract 3.3a). 16.5 kB more with the new form of Home (decision 0049): 7.5 kB are the outlines of the signs, 4.7 kB the file that puts the modules in their places, which was partly in the first load, and the rest the small cards, the signs and their choice. 1.5 kB more: tiles that grow until a large screen is filled, and a length of time in whole words (decision 0056). */
    // 4.8 kB more: the rows, pictures and switches of the setup, and the signs of Now as pictures (decision 0046).
    // 1.8 kB more: the remote of a TV, with the list of which TVs can have one (contract 3.3b).
    // 3.7 kB more: the new form of Home (decision 0056). The example on this page is that same element, from the same file: nothing is there twice.
    // 0.6 kB more: Home keeps what fitted the last time, so that nothing comes or goes while it loads.
    // 3.1 kB more: the choices for the Media page, with the radio (contract 3.3c).
    // 0.5 kB more: Energy, whose choices are a file of their own.
    // 0.1 kB more: as the Energy page, shared with the tablet at rest.
    modules: 93_100,
    /** The part Energy of that page (contract 3.3d), fetched when somebody opens it. */
    energy: 31_200,
    /** The pencil of a room (contract 2.5a). Apart, so who changes the home does not download it. */
    // 0.2 kB more: the part "Buttons and controls" (contract 3.3a).
    // 0.1 kB more: the list that it shares with the setup knows switches (decision 0046).
    // 1.2 kB more: its lists have switches (decision 0046).
    room: 23_400,
  },
  /** The panel and what it imports. Every other file at the start is one more request. */
  firstFiles: 2,
  /** The files that every page but the home asks for: two with code and one with words. A browser fetches six at the same time from Home Assistant over HTTP/1.1, and a page adds the files of its cards. */
  restFiles: 3,
  /** Our own code in the first load of the demo page, without Lit, the invented houses and the demo (79.2 kB with the last look of a person on the device, decision 0039: without it the page jumps under a finger just after it opens). 0.5 kB more: what Home with modules needs before its file is here, so that nothing jumps (contract 3.2, section 7). */
  // 0.12 kB more: the music sign, measured at 122 bytes. It may not go up further.
  // 0.15 kB more: Energy and the rule of the bar, after 0.6 kB went out.
  productBytes: 80_070,
  /** The files that the Cards view fetches on demand, minified (the files of the cards, their icons and the words of one language: 115.3 kB). */
  // 0.5 kB more: the sign for a silent thing, which was in the first load. 0.5 kB more: the text of a date, too.
  // 0.9 kB more: the start of an action, too. 0.1 kB more: the lightning sign of the energy tile.
  // 8.3 kB more: the card of a control, which most homes never fetch, and the questions of scripts, scenes,
  // buttons and automations (contract 3.3a).
  // 2.5 kB more (0.8 kB over the line): a choice on a control unfolds rows of our own (decision 0048).
  // 2 kB more: that choice is an element of its own, and the button that opens a remote (contract 3.3b).
  // 6.8 kB more, for the same reasons.
  // 1.6 kB more: the short forms of the cards among the controls of Home (decision 0056).
  // 0.6 kB more: those two in fewer lines.
  // 0.7 kB more: a media player as the base of the card of a group (contract 3.3c).
  // 0.1 kB more: a choice of a few options can be buttons (contract 3.3d).
  cardFileBytes: 146_400,
  /** The files that the history dialog fetches on its first tap (23.5 kB). */
  historyFileBytes: 24_700,
};

/** The entries of the files that are fetched on demand (besides `PART_ENTRIES`), as esbuild names them in the metafile. */
export const ON_DEMAND_ENTRIES = {
  cards: "frontend/demo/cards-view.ts",
  history: "frontend/src/app/history.ts",
};

/** Files that only the cards need: words, icons and the cards themselves. Never in the first load. */
export const ON_DEMAND = [
  /^frontend\/src\/icons\/paths\.ts$/,
  /^frontend\/src\/layout\/lazy-cell\.ts$/,
  /^frontend\/src\/i18n\/(?:index|en|nl|(?:en|nl)-(?:cards|pages|edit|safety|room|setup|file|modules)|invite)\.ts$/,
  /^frontend\/src\/cards\/(?:items|history)\//,
  /^frontend\/src\/edit\//,
  /^frontend\/src\/design\/fonts\.ts$/,
  /^frontend\/fonts\//,
  /^frontend\/src\/app\/(?:invite|not-now)\.ts$/,
  /^frontend\/src\/modules\//,
  /^frontend\/src\/pages\/home-line\.ts$/,
  /^frontend\/src\/cards\/base\/(?:item-card|slider|deliberate-dialog)\.ts$/,
];

/**
 * @param {{ outputs: Record<string, { bytes: number, imports: { path: string, kind: string }[], inputs: Record<string, { bytesInOutput: number }> }> }} meta
 * @param {string} entryName the file name of the entry, for example "demo.js"
 */
export function firstLoad(meta, entryName) {
  const entry = Object.keys(meta.outputs).find((path) => path.split("/").pop() === entryName);
  if (entry === undefined) throw new Error(`first load: no output is called ${entryName}`);
  const files = [];
  const todo = [entry];
  while (todo.length > 0) {
    const path = todo.pop();
    if (files.includes(path)) continue;
    files.push(path);
    for (const i of meta.outputs[path].imports)
      if (i.kind === "import-statement") todo.push(i.path);
  }
  const share = { product: 0, demo: 0, libraries: 0 };
  const sources = [];
  let total = 0;
  for (const path of files) {
    total += meta.outputs[path].bytes;
    for (const [source, { bytesInOutput }] of Object.entries(meta.outputs[path].inputs)) {
      if (bytesInOutput === 0) continue;
      sources.push(source);
      if (source.startsWith("frontend/src/")) share.product += bytesInOutput;
      else if (source.includes("node_modules/")) share.libraries += bytesInOutput;
      else share.demo += bytesInOutput;
    }
  }
  return { files: files.length, total, ...share, sources };
}

/** The bytes of the words of one language: the longest. Without such files, as in a test, none. */
export function wordBytes(meta, entries) {
  const outputs = Object.values(meta.outputs);
  return Math.max(
    0,
    ...entries.map((entry) => outputs.find((output) => output.entryPoint === entry)?.bytes ?? 0),
  );
}

/**
 * The bytes that a view fetches on demand: its own file and everything that file imports directly,
 * except what the first load has already fetched. The history dialog is counted after the cards. Sizes are the minified files, like the panel.
 * @param {{ outputs: Record<string, { bytes: number, entryPoint?: string, imports: { path: string, kind: string }[] }> }} meta
 * @param {string} entryName the file name of the entry of the first load, for example "demo.js"
 * @returns {{ cards: number, history: number }}
 */
export function onDemandBytes(meta, entryName) {
  const staticImports = (start) => {
    const files = new Set();
    const todo = [start];
    while (todo.length > 0) {
      const path = todo.pop();
      if (files.has(path)) continue;
      files.add(path);
      for (const i of meta.outputs[path].imports)
        if (i.kind === "import-statement") todo.push(i.path);
    }
    return files;
  };
  const entry = Object.keys(meta.outputs).find((path) => path.split("/").pop() === entryName);
  if (entry === undefined) throw new Error(`on demand: no output is called ${entryName}`);
  const first = staticImports(entry);
  const filesOf = (entryPoint, already) => {
    const start = Object.keys(meta.outputs).find((p) => meta.outputs[p].entryPoint === entryPoint);
    if (start === undefined) throw new Error(`on demand: no output starts at ${entryPoint}`);
    return [...staticImports(start)].filter((path) => !already.has(path));
  };
  const bytesOf = (paths) => paths.reduce((sum, path) => sum + meta.outputs[path].bytes, 0);
  // The Energy page, the modules of Home, the remote of a TV, the slider of a group and the page of the speakers are no card.
  const {
    energy: _energy,
    extras: _extras,
    group: _group,
    remote: _remote,
    speakers: _speakers,
    ...cardEntries
  } = PART_ENTRIES;
  const parts = Object.values(cardEntries).filter((entryPoint) =>
    Object.values(meta.outputs).some((output) => output.entryPoint === entryPoint),
  );
  // The view itself, and the files of the cards that it asks for.
  const cards = [
    ...new Set([ON_DEMAND_ENTRIES.cards, ...parts].flatMap((entry) => filesOf(entry, first))),
  ];
  // The history button is on a card, so the files of the cards are there when it is tapped.
  const history = filesOf(ON_DEMAND_ENTRIES.history, new Set([...first, ...cards]));
  return { cards: bytesOf(cards) + wordBytes(meta, WORD_ENTRIES.rest), history: bytesOf(history) };
}

/**
 * Problems as texts; an empty list means the sizes are fine. `fetched` is `onDemandBytes` of the
 * same build: without it only the first load and the panel are checked.
 */
export function sizeProblems(panelBytes, load, fetched) {
  const problems = [];
  const say = (what, size, limit) => {
    if (size > limit) problems.push(`${what} is ${size} bytes, the limit is ${limit}`);
  };
  say("the panel", panelBytes, LIMITS.panelBytes);
  say("our own code in the first load", load.product, LIMITS.productBytes);
  if (fetched !== undefined) {
    say("the size of the Cards view files fetched on demand", fetched.cards, LIMITS.cardFileBytes);
    say(
      "the size of the history dialog files fetched on demand",
      fetched.history,
      LIMITS.historyFileBytes,
    );
    if (fetched.cards === 0 || fetched.history === 0)
      problems.push("a size is zero, nothing was measured");
  }
  // A reading of nothing is a broken check, not a small page.
  if (panelBytes === 0 || load.product === 0) problems.push("a size is zero, nothing was measured");
  for (const source of load.sources) {
    if (ON_DEMAND.some((pattern) => pattern.test(source))) {
      problems.push(`${source} is in the first load, but it belongs to a file on demand`);
    }
  }
  return problems;
}
