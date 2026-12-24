/** Hands on a surface of the test's own: it is held when the test says so, and has as many pictures as wanted. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import { act, js, page } from '../page.ts';
import { mouse, start } from './motions.ts';

beforeEach(async () => { if (page) await start(); });

/** A second canvas over the page, with a surface and pictures of the test's own. `mine` says what they were told. */
const own = (pictures: number, zoom: number) => js(`{
  const { listenToHands } = await import('/web/canvas/hands.js');
  document.body.insertAdjacentHTML('beforeend', \`<section class="canvas" id="own" tabindex="0" style="z-index: 99"><div class="world" style="scale: ${zoom}">
    <div class="tile" data-id="t0" style="left: 0; top: 0; width: 168px; height: 120px">
      <button style="position: absolute; left: 90px; top: 10px">Lại</button><input style="position: absolute; left: 90px; top: 60px; width: 40px">
    </div></div></section>\`);
  const el = document.getElementById('own');
  const list = Array.from({ length: ${pictures} }, (_, n) => ({ id: 't' + n, x: (n % 50) * 190, y: Math.floor(n / 50) * 220, w: 168, h: 120 + (n % 7) * 8 }));
  const state = { view: { chosen: [] }, project: { writer: true }, open: {} };
  window.mine = { state, held: false, carried: [], placed: 0, asked: 0 };
  const store = { get: () => state, setView: (patch) => { Object.assign(state.view, patch); }, place: () => { mine.placed++; } };
  const surface = {
    el, world: el.firstChild, at: () => ({ x: 0, y: 0, scale: ${zoom} }), go() {}, isHeld: () => mine.held,
    spotAt: ({ clientX, clientY }) => [clientX / ${zoom}, clientY / ${zoom}],
  };
  const tiles = {
    list: () => { mine.asked++; return list; }, tile: (id) => list.find((one) => one.id === id),
    carry: (places) => { mine.carried.push(places && Object.keys(places).length); },
  };
  listenToHands({ root: document.body, prompt: { isOpen: () => false }, store }, surface, tiles);
}`);

act('while the canvas is moved nothing else reacts, nor on a button or a field in a frame', async () => {
  await own(2, 1);
  await page.click('#own button');
  await page.click('#own input');
  assert.deepEqual(await js('mine.state.view.chosen'), []);
  await js('mine.held = true');
  const drag = async () => { await mouse('Pressed', [20, 20]); await mouse('Moved', [60, 60]); await mouse('Moved', [90, 90]); await mouse('Released', [90, 90]); };
  await drag();
  assert.deepEqual(await js('[mine.state.view.chosen, mine.carried, mine.placed]'), [[], [], 0]);
  await js('mine.held = false');
  await drag();
  assert.deepEqual(await js('[mine.state.view.chosen, mine.carried, mine.placed]'), [['t0'], [1, 1, 1, null], 1], 'told of every move, and at last to let go');
});

act('with 1500 pictures in sight a move takes a moment', async () => {
  await own(1500, 0.13);
  await js(`{ window.times = []; let from = 0; const all = { capture: true };
    addEventListener('pointermove', () => { from = performance.now(); }, all); addEventListener('pointermove', () => { times.push(performance.now() - from); }); }`);
  for (const many of [false, true]) {
    if (many) await js(`mine.state.view.chosen = Array.from({ length: 1500 }, (_, n) => 't' + n)`);
    await mouse('Pressed', [10, 8]);
    for (let n = 1; n <= 40; n++) await mouse('Moved', [10 + n * 20, 8 + n * 11]);
    await mouse('Released', [810, 448]);
    const times = await js<number[]>('times.splice(0).sort((a, b) => a - b)');
    assert.ok(times[20]! < 4 && times.length >= 40, `${times[20]} ms, at most ${times.at(-1)}`);
  }
  assert.deepEqual(await js('[mine.asked < 10, mine.placed, mine.carried.at(-2)]'), [true, 2, 1500]);
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
