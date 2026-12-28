// Runs inside the page after the candidate's module. Plain JS, never bundled.
// It measures: first contentful paint of the tile (navigation start based),
// the rAF after insertion, a click check, and the script time of a 10 Hz
// update for 2 s (read from CDP by the Node side through window.__mark).
const tag = document.body.dataset.tag;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const channel = new MessageChannel();
const tasks = [];
channel.port1.onmessage = () => tasks.shift()();
const nextTask = () => new Promise((r) => { tasks.push(r); channel.port2.postMessage(0); });
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

async function run() {
  await customElements.whenDefined(tag);
  const icons = globalThis.__ICONS;
  const host = document.getElementById('host');
  const el = document.createElement(tag);
  el.name = 'Living room';
  el.icon = icons[0];
  el.on = false;
  el.temperature = 20.5;
  host.append(el);
  const rafAt = await new Promise((r) => requestAnimationFrame(() => r(performance.now())));

  // First contentful paint: the page holds nothing but the tile.
  let fcp = null;
  for (let i = 0; i < 500 && fcp === null; i++) {
    const entry = performance.getEntriesByName('first-contentful-paint')[0];
    if (entry) fcp = entry.startTime;
    else await nextFrame();
  }

  // Behaviour: click toggles aria-pressed and the "on" class.
  const btn = () => el.shadowRoot.querySelector('button');
  const pressedBefore = btn().getAttribute('aria-pressed');
  btn().click();
  await nextFrame();
  const pressedAfter = btn().getAttribute('aria-pressed');
  const classAfter = btn().classList.contains('on');
  const labelOk = btn().getAttribute('aria-label') === 'Living room';
  const iconOk = el.shadowRoot.querySelector('path').getAttribute('d') === icons[0];
  btn().click();
  await nextFrame();

  // Update window: a mocked hass object updated at 10 Hz for 2 s.
  // updateWorkMs = in-page wall time from the property set until the next task
  // (so every microtask render has run), minus the same wait with no set.
  const hass = { states: { 'sensor.room_temperature': { state: '20.5' } } };
  await globalThis.__mark('window-start');
  const t0 = performance.now();
  let work = 0;
  let base = 0;
  for (let i = 0; i < 20; i++) {
    hass.states['sensor.room_temperature'].state = String(18 + i * 0.25);
    const a = performance.now();
    el.temperature = Number(hass.states['sensor.room_temperature'].state);
    await nextTask();
    work += performance.now() - a;
    const b = performance.now();
    await nextTask();
    base += performance.now() - b;
    await sleep(100);
  }
  await sleep(50);
  const windowMs = performance.now() - t0;
  await globalThis.__mark('window-end');
  await nextFrame();
  const updateWorkMs = work - base;
  const shown = el.shadowRoot.querySelector('.temp').textContent;
  const rerenderOk = shown.includes('22.8');

  globalThis.__result = {
    fcpMs: fcp, rafMs: rafAt, pressedBefore, pressedAfter, classAfter,
    labelOk, iconOk, rerenderOk, shown, windowMs, updateWorkMs,
  };
  globalThis.__done = true;
}

run().catch((err) => {
  globalThis.__result = { error: String(err && err.stack || err) };
  globalThis.__done = true;
});
