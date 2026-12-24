/** Pictures that are carried: with the mouse and with a finger, in line with others, and while the canvas moves under them. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import type { Id, Spot } from '../../../src/shared/types.ts';
import { act, js, middle, page, see, tile } from '../page.ts';
import { alt, beside, by, chosen, corner, count, isUnder, look, mouse, places, press, rects, rest, scale, start, three, touch, type Rect } from './motions.ts';

beforeEach(async () => { if (page) await start(); });

act('a drag carries all that are chosen, is one step, and can be taken back', async () => {
  const ids: [Id, Id, Id] = ['v7x0', 'v8x0', await js(`document.querySelector('.tile.waiting').dataset.id`)];
  const [first, second, third] = ids;
  await three(ids);
  await press(first);
  for (const id of [second, third]) await press(id, 'shift');
  const before = await places(...ids);
  const at = await middle(tile(first));
  await mouse('Moved', at);
  await mouse('Pressed', at);
  await mouse('Moved', by(at, 3, 0), 'alt');
  assert.deepEqual([await chosen(), await js(`document.querySelector('.canvas').hasPointerCapture(1)`)], [ids, false], 'not a drag yet');
  await mouse('Moved', by(at, 40, 70), 'alt');
  await isUnder(first, by(at, 40, 70), 'the picture goes along');
  assert.deepEqual([await js('placed'), await places(...ids)], [[], before], 'the store is told at the end');
  await mouse('Moved', by(at, 60, 120), 'alt');
  await mouse('Released', by(at, 60, 120), 'alt');
  const [dx, dy] = [60, 120].map(((zoom) => (px: number) => Math.round(px / zoom))(await scale())) as Spot;
  const after = before.map((spot) => by(spot, dx, dy));
  assert.deepEqual([await places(...ids), await chosen(), await js('placed.length')], [after, ids, 1]);
  await isUnder(first, by(at, 60, 120), 'it stays there');
  await js('store.undo()');
  assert.deepEqual(await places(...ids), before);
  await isUnder(first, at, 'they are drawn there too');
  await js('store.redo()');
  assert.deepEqual([await places(...ids), await count('.guide')], [after, 0]);
});

act('Shift on a chosen picture may be the start of a drag: it is only taken out when there was none', async () => {
  await three();
  await press('v7x0');
  await press('v8x0', 'shift');
  const [at, before] = [await middle(tile('v8x0')), await places('v7x0', 'v8x0')];
  await mouse('Pressed', at, 'shift');
  await mouse('Moved', by(at, 0, 50), 'shift');
  await mouse('Released', by(at, 0, 50), 'shift');
  const after = await places('v7x0', 'v8x0');
  assert.deepEqual([await chosen(), after.every(([, y], n) => y > before[n]![1])], [['v7x0', 'v8x0'], true]);
});

act('Escape puts the pictures back, and the rest of the gesture does nothing', async () => {
  await three();
  const [at, before] = [await middle(tile('v7x0')), await places('v7x0')];
  await mouse('Pressed', at);
  await mouse('Moved', by(at, 90, 90));
  await isUnder('v7x0', by(at, 90, 90), 'on its way');
  await js(`window.heard = 0; document.addEventListener('keydown', () => { heard++; }, true)`);
  await page.key('Escape');
  await isUnder('v7x0', at, 'back');
  await mouse('Moved', by(at, 200, 200));
  await mouse('Released', by(at, 200, 200));
  assert.deepEqual([await js('placed'), await places('v7x0'), await chosen(), await js('heard'), await count('.guide')], [[], before, ['v7x0'], 0, 0]);
  await page.key('Escape');
  assert.equal(await js('heard'), 1, 'without a drag Escape is for the others');
});

act('a pointer that is lost moves nothing', async () => {
  await three();
  const [at, before] = [await middle(tile('v7x0')), await places('v7x0')];
  for (const lose of [() => js(`window.dispatchEvent(new Event('blur'))`), () => page.move(...by(at, 95, 95))]) {
    await mouse('Pressed', at);
    await mouse('Moved', by(at, 90, 90));
    await lose();
    await isUnder('v7x0', at, 'back');
    await mouse('Released', by(at, 90, 90));
  }
  await touch('Start', at);
  await touch('Move', by(at, 50, 80));
  await isUnder('v7x0', by(at, 50, 80), 'under the finger');
  await touch('Cancel');
  await isUnder('v7x0', at, 'back');
  assert.deepEqual([await js('placed'), await places('v7x0')], [[], before]);
});

act('a pen and a finger move pictures, two fingers never do, and the ground is not for a finger to choose', async () => {
  const from = await three();
  const [at, before] = [await middle(tile('v7x0')), await places('v7x0')];
  await js(`window.kinds = new Set(); addEventListener('pointermove', ({ pointerType }) => { kinds.add(pointerType); })`);
  await mouse('Pressed', at, 'none', 'pen');
  await mouse('Moved', by(at, 40, 60), 'alt', 'pen');
  await isUnder('v7x0', by(at, 40, 60), 'under the pen');
  await mouse('Released', by(at, 40, 60), 'alt', 'pen');
  assert.deepEqual([await js('[...kinds].join()'), await js('placed.length')], ['pen', 1]);
  await js('store.undo(); placed.length = 0');
  await isUnder('v7x0', at, 'back again');
  await touch('Start', at);
  await touch('Move', by(at, 40, 60));
  await isUnder('v7x0', by(at, 40, 60), 'under the finger');
  await touch('End');
  assert.deepEqual([await js('placed.length'), await chosen()], [1, ['v7x0']]);
  await js('store.undo()');
  await isUnder('v7x0', at, 'back again');
  await touch('Start', at);
  await touch('Move', by(at, 40, 60));
  await touch('Start', by(at, 40, 60), by(at, -200, 60));
  await touch('Move', by(at, 90, 90), by(at, -200, 60));
  await touch('End');
  assert.deepEqual([await places('v7x0'), await js('placed.length')], [before, 1]);
  // Well away from the pictures: a browser takes a finger beside one for a finger on it.
  const [was, bare] = [await chosen(), by(from, -100, -20)];
  await touch('Start', bare);
  await touch('Move', by(bare, 60, 60));
  assert.deepEqual([await chosen(), await count('.marquee')], [was, 0]);
  await touch('End');
});

act('a frame that is carried while its picture arrives stays in the hand, one that goes is let go', async () => {
  const id = await js<Id>(`document.querySelector('.tile.waiting').dataset.id`);
  await three([id, 'v8x0', 'v9x0']);
  const [at, [before]] = [await middle(tile(id)), await places(id)];
  await mouse('Pressed', at);
  await mouse('Moved', by(at, 100, -90), 'alt');
  await js('agent({ pause: 0 })');
  await see(`document.querySelector('${tile(id)}').classList.contains('new')`, 'the picture is there');
  await mouse('Moved', by(at, 120, -90), 'alt');
  await mouse('Released', by(at, 120, -90), 'alt');
  const zoom = await scale();
  assert.deepEqual([await places(id), await js('placed.length')], [[by(before!, Math.round(120 / zoom), Math.round(-90 / zoom))], 1]);
  const next = await middle(tile('v8x0'));
  await mouse('Pressed', next);
  await mouse('Moved', by(next, 0, 60));
  // Somebody turned it down in another window.
  await js(`store.toggleReject(['v8x0'])`);
  await mouse('Moved', by(next, 0, 90));
  await mouse('Released', by(next, 0, 90));
  assert.deepEqual([await js('placed.length'), await count('.guide')], [1, 0]);
});

act('scrolling and zooming in the middle of a drag leave the pictures under the hand', async () => {
  await three();
  const at = await middle(tile('v8x0'));
  const to = by(at, 200, 60);
  const [before] = await places('v8x0');
  await mouse('Pressed', at);
  await mouse('Moved', to, 'alt');
  const spot = () => js<Spot>(`desk.canvas.spotAt({ clientX: ${to[0]}, clientY: ${to[1]} })`);
  const from = await spot();
  const scroll = async () => { for (let n = 0; n < 12; n++) await page.wheel(...to, 10, 8, { mods: 'alt' }); };
  const [off] = await Promise.all([beside('v8x0', to, 40), scroll()]);
  assert.ok(off < 2, `${off} px beside the hand on the way`);
  await see(`desk.canvas.spotAt({ clientX: ${to[0]}, clientY: ${to[1]} })[0] > ${from[0]} + 50`, 'the canvas is scrolled');
  await isUnder('v8x0', to, 'scrolled');
  for (const way of [1, 1, -1]) await js(`desk.canvas.zoomBy(${way})`);
  await rest();
  await isUnder('v8x0', to, 'zoomed');
  const [now, zoom, [size]] = [await spot(), await scale(), await rects(tile('v8x0'))];
  await mouse('Released', to, 'alt');
  const [after] = await places('v8x0');
  const away = [after![0] + size!.width / zoom / 2 - now[0], after![1] + size!.height / zoom / 2 - now[1]];
  assert.ok(away.every((one) => Math.abs(one) <= 1), `${away} beside the hand at the end`);
  assert.deepEqual([await js('placed.length'), String(after) === String(before)], [1, false]);
});

act('close to others a picture comes in line with them, a line shows with which, and Option lets it go', async () => {
  // Side by side, the second 40 px lower than the first.
  await js('store.place({ v7x0: [0, 2000], v8x0: [300, 2040] })');
  for (const zoom of [2, 0.4, 1]) {
    await look(['v7x0', 'v8x0'], zoom);
    const at = await middle(tile('v8x0'));
    const inLine = by(at, 0, -40 * zoom);
    const near = by(inLine, 0, -5);
    await mouse('Pressed', at);
    await mouse('Moved', near);
    await isUnder('v8x0', inLine, `the tops are in line at ${zoom}`);
    const [left, right, line] = await rects(tile('v7x0'), tile('v8x0'), '.guide') as [Rect, Rect, Rect];
    const drawn = [line.x - left.x, line.y - left.y, line.right - right.right].map((off) => Math.abs(off) <= 1);
    assert.deepEqual([await count('.world > .guide'), drawn, line.height.toFixed(2)], [1, [true, true, true], '1.00'], 'from one to the other, one px of the page');
    await alt('rawKeyDown');
    await isUnder('v8x0', near, 'free at once');
    assert.equal(await count('.guide'), 0);
    await alt('keyUp');
    await isUnder('v8x0', inLine, 'in line again');
    await mouse('Released', near);
    assert.deepEqual([await places('v8x0'), await count('.guide')], [[[300, 2000]], 0]);
    await js('store.undo()');
    await isUnder('v8x0', at, 'as before');
  }
});

act('close to the edge of the page the canvas comes along, slowly and without trembling', async () => {
  await three();
  const at = await middle(tile('v8x0'));
  const edge: Spot = [1436, at[1]];
  await mouse('Pressed', at);
  await mouse('Moved', [1200, at[1]], 'alt');
  const [from] = await corner();
  await mouse('Moved', edge, 'alt');
  await page.sleep(100);
  const off = await beside('v8x0', edge);
  assert.ok(off < 2, `${off} px beside the hand on the way`);
  assert.ok((await corner())[0] > from! + 20, 'it has come along');
  await mouse('Moved', [1200, at[1]], 'alt');
  const lies = await corner();
  await page.sleep(100);
  assert.deepEqual(await corner(), lies, 'away from the edge it rests');
  await mouse('Released', [1200, at[1]], 'alt');
  assert.equal(await js('placed.length'), 1);
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
