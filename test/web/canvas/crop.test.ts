/** The frame for cutting a part out of a picture: hands, keys and the shapes, and the canvas that moves under it. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import type { Spot } from '../../../src/shared/types.ts';
import { act, js, middle, open, page } from '../page.ts';
import { bar, begin, beside, frame, hand, IS_ON, IS_OVER, isThere, picture, pull, px, shape } from './cropping.ts';
import { by, chosen, mouse, press, rects, rest, touch } from './motions.ts';

beforeEach(async () => { if (page) await open(); });
const COMMAND = { mods: process.platform === 'darwin' ? 'meta' : 'ctrl' };
const SHIFT = { mods: 'shift' };
const focus = () => js<string>('document.activeElement.className');

act('C lays a frame over the whole file, a tenth inside of every side, and a bar in place of the box', async () => {
  const id = await picture(600, 300);
  await js(`desk.canvas.look(['${id}'])`);
  await rest();
  await press(id);
  const [box] = await rects('.prompt');
  await page.key('c');
  await isThere();
  assert.deepEqual([await js('desk.canvas.scale()'), await chosen(), await js(`document.querySelector('.crop-paper > img').naturalWidth`)], [3, [id], 600], 'close to it, not the small file');
  assert.deepEqual(await bar(), ['Tỉ lệ: Tự do', '480×240 px', 'Huỷ', 'Cắt']);
  const [place, below] = await js<[Spot, string]>(`(({ left, bottom, width, height }) => [[left, bottom, width, height], document.querySelector('#app').style.getPropertyValue('--inset-bottom')])(document.querySelector('.crop-bar').getBoundingClientRect())`);
  assert.deepEqual([place, below], [[box!.x, box!.bottom, box!.width, box!.height], `${900 - box!.y + 12}px`], 'where the box was, and the canvas is told');
  assert.deepEqual(await js(`['.crop-frame', '.crop-bar'].map((at) => document.querySelector(at).getAttribute('aria-label'))`), ['Khung cắt, dời bằng phím mũi tên', 'Cắt khung']);
  assert.equal(await focus(), 'crop-frame');
});

act('in a window that gets smaller the frame stays in sight, above its bar', async () => {
  await begin();
  await page.sleep(700);
  await page.size(560, 420);
  await page.sleep(100);
  await rest();
  const [on, below] = await rects('.crop-frame', '.crop-bar');
  assert.ok(on!.x >= 0 && on!.y >= 0 && on!.right <= 560 && on!.bottom <= below!.y, JSON.stringify([on, below]));
});

act('sides, corners and the whole frame follow the hand in whole px and stay in the picture', async () => {
  await begin();
  assert.deepEqual(await frame(), [12, 9, 108, 81]);
  await pull('e', 5.3, 40);
  assert.deepEqual(await frame(), [12, 9, 113, 81]);
  await pull('nw', 10, 20);
  assert.deepEqual(await frame(), [22, 29, 113, 81]);
  await pull('all', -6, 3.4);
  assert.deepEqual([await frame(), (await bar())[1]], [[16, 32, 107, 84], '91×52 px']);
  await pull('all', 100, 100);
  assert.deepEqual(await frame(), [29, 38, 120, 90]);
  await pull('n', 0, 200);
  assert.deepEqual(await frame(), [29, 82, 120, 90], 'no smaller than 8 px');
  await pull('nw', -200, -200);
  await pull('w', 30, 0);
  assert.deepEqual(await frame(), [30, 0, 120, 90]);
});

act('thirds show while a hand is at it, and Escape gives back what it has done', async () => {
  await begin();
  const lines = () => js<string>(`getComputedStyle(document.querySelector('.crop-frame'), '::before').visibility`);
  const at = await hand('sw');
  await mouse('Pressed', at);
  await mouse('Moved', by(at, 60, -40));
  assert.deepEqual([await lines(), (await frame()).join() !== '12,9,108,81'], ['visible', true]);
  await page.key('Escape');
  assert.deepEqual([await lines(), await frame(), await js(IS_ON)], ['hidden', [12, 9, 108, 81], true]);
  await mouse('Moved', by(at, 90, -90));
  await mouse('Released', by(at, 90, -90));
  assert.deepEqual(await frame(), [12, 9, 108, 81]);
});

act('with Shift a corner keeps the shape, with Option it grows from its middle, whenever the key comes', async () => {
  await begin();
  await pull('se', -48, 0);
  assert.deepEqual(await frame(), [12, 9, 60, 81]);
  await pull('nw', 24, 36, 'shift');
  assert.deepEqual(await frame(), [36, 45, 60, 81], 'half as large');
  await pull('e', 10, 0, 'alt');
  assert.deepEqual(await frame(), [26, 45, 70, 81]);
  const [at, one] = [await hand('se'), await px()];
  const key = (type: 'rawKeyDown' | 'keyUp', key: 'Alt' | 'Shift') => page.send('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: key === 'Alt' ? 18 : 16 });
  await mouse('Pressed', at);
  await mouse('Moved', by(at, 4 * one, 9 * one));
  assert.deepEqual(await frame(), [26, 45, 74, 90]);
  await key('rawKeyDown', 'Alt');
  assert.deepEqual(await frame(), [22, 36, 74, 90]);
  await key('keyUp', 'Alt');
  await key('rawKeyDown', 'Shift');
  assert.deepEqual(await frame(), [26, 45, 81, 90]);
  await key('keyUp', 'Shift');
  await mouse('Released', by(at, 4 * one, 9 * one));
  assert.deepEqual(await frame(), [26, 45, 74, 90]);
});

act('a shape out of the menu holds for every handle, until it is free again', async () => {
  await begin();
  await shape('1:1');
  assert.deepEqual([await frame(), await bar()], [[19, 4, 102, 87], ['Tỉ lệ: 1:1', '83×83 px', 'Huỷ', 'Cắt']]);
  for (const name of ['n', 'e', 's', 'w', 'nw', 'ne', 'sw', 'se'] as const) {
    await pull(name, name.includes('w') ? 7 : -7, name.includes('n') ? 7 : -7);
    const [left, top, right, bottom] = await frame() as [number, number, number, number];
    assert.equal(right - left, bottom - top, name);
  }
  assert.equal((await bar())[1], '27×27 px', 'each of the eight took 7 px');
  await shape('3:4');
  const [left, top, right, bottom] = await frame() as [number, number, number, number];
  assert.deepEqual([right - left, bottom - top], [23, 31]);
  await shape('Tự do');
  assert.deepEqual(await frame(), [left, top, right, bottom]);
  await pull('e', 9, 0);
  assert.deepEqual(await frame(), [left, top, right + 9, bottom]);
});

act('arrows move it by a px and with Shift by ten, the menu closes first, and the canvas hears no letter', async () => {
  const id = await begin();
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await page.key(key);
  assert.deepEqual(await frame(), [14, 10, 110, 82]);
  await page.key('ArrowLeft', SHIFT);
  await page.key('ArrowUp', SHIFT);
  assert.deepEqual(await frame(), [4, 0, 100, 72]);
  const before = await js('[store.get().open.layout, store.get().view]');
  for (const key of ['k', 'x', 'r', 'a', 'p', 'v', '/', 'Delete', 'f']) await page.key(key);
  await page.key('z', COMMAND);
  assert.deepEqual([await js('[store.get().open.layout, store.get().view]'), await js('store.get().canUndo'), await js(IS_ON)], [before, true, true]);
  await page.key('=', COMMAND);
  assert.ok(await js<boolean>('desk.canvas.scale() > 3'), 'the canvas is zoomed all the same');
  await page.click('.crop-bar .dd');
  await page.key('Escape');
  assert.deepEqual([await js('desk.menus.isOpen()'), await js(IS_ON), await focus()], [false, true, 'crop-frame']);
  await page.key('Escape');
  assert.deepEqual([await js(IS_OVER), await chosen(), await focus()], [true, [id], 'canvas']);
});

act('Tab goes from the frame to the bar and back, and there Enter presses the button that has the ring', async () => {
  await begin();
  await page.key('Tab');
  assert.equal(await js(`document.activeElement.matches('.crop-bar .dd:focus-visible')`), true);
  await page.key('Tab', SHIFT);
  assert.equal(await js(`document.activeElement.matches('.crop-frame:focus-visible')`), true, 'the frame has a ring as well');
  await page.key('Tab');
  await page.key('Tab');
  await page.key('ArrowDown');
  assert.deepEqual(await frame(), [12, 10, 108, 82], 'arrows are for the frame there too');
  await page.key('Enter');
  assert.deepEqual([await js(IS_OVER), await js('store.get().open.items[5].variants.length')], [true, 2], 'that was “Huỷ”');
});

act('the canvas moves and grows under it: the frame stays on its picture, the handles as large as they are', async () => {
  const id = await begin();
  const at = await middle('.crop-frame');
  const sizes = () => js<number[]>(`['.crop-marks > i', '[data-grip="se"]'].map((at) => document.querySelector(at).getBoundingClientRect().width)`);
  const same = async (what: string) => {
    await rest();
    assert.deepEqual([await frame(), await sizes()], [[12, 9, 108, 81], [10, 24]], what);
    assert.ok(await beside(id) < 0.1, `${what}: ${await beside(id)} px beside the picture`);
  };
  await page.wheel(...at, 130, -70);
  await same('wheel');
  await page.pinch(...at, -60);
  await page.pinch(...at, -60);
  await same('pinch');
  await js(`document.querySelector('.crop-frame').focus()`);
  await page.key(' ', { hold: true });
  await page.drag(...at, at[0] - 90, at[1] + 50);
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space' });
  await same('Space');
  await page.drag(...at, at[0] + 60, at[1] + 20, { button: 'middle' });
  await same('the middle button');
  for (let n = 0; n < 8; n++) await page.pinch(...at, 40);
  assert.ok(await js<number>('desk.canvas.scale()') < 1.6);
  assert.deepEqual([await sizes(), await beside(id) < 0.1], [[10, 24], true], 'from afar');
  await page.click('.top [aria-label="Xem hết"]');
  await rest();
  assert.ok(await beside(id) < 0.1, 'the whole board');
});

act('a hand that holds on goes along with the canvas', async () => {
  await begin();
  const at = await hand('se');
  await mouse('Pressed', at);
  await mouse('Moved', by(at, -100, -100));
  const [, , right] = await frame() as [number, number, number, number];
  await page.wheel(...by(at, -100, -100), 80, 0);
  await rest();
  const [, , now] = await frame() as [number, number, number, number];
  assert.ok(Math.abs(now - right - 80 / await px()) <= 1, `${right} ${now}`);
  const [drawn] = await rects('.crop-frame');
  assert.ok(Math.abs(drawn!.right - at[0] + 100) < 3, 'still under the pointer');
  await mouse('Released', by(at, -100, -100));
});

act('beside the picture a press does nothing, with any button, and a finger moves the canvas', async () => {
  const id = await begin();
  await js('desk.canvas.zoomTo(1.5)');
  await rest();
  // The name of another picture, which can be changed with a double click, and the ground.
  const other = await js<Spot>(`(() => { const r = [...document.querySelectorAll('.tile-name')].filter((one) => one.checkVisibility()).map((one) => one.getBoundingClientRect())
    .find((r) => r.x > 20 && r.right < 1400 && r.y > 80 && r.bottom < 780); return [r.x + 8, r.y + 8]; })()`);
  const [bare, before] = [await js<Spot>('[14, 420]'), await frame()];
  for (const at of [bare, other]) {
    await page.click(...at);
    await page.click(...at, { count: 2 });
    await page.click(...at, { button: 'right' });
    await page.drag(...at, at[0] + 80, at[1] + 60);
    assert.deepEqual([await chosen(), await js('desk.menus.isOpen()'), await js(`document.querySelectorAll('.marquee, .hovered, .tile-field').length`), await js(IS_ON)], [[id], false, 0, true], at.join());
  }
  await touch('Start', bare);
  await touch('End');
  assert.deepEqual([await chosen(), await js(IS_ON)], [[id], true], 'a tap');
  const [was] = await rects('.crop-frame');
  await touch('Start', bare);
  await touch('Move', by(bare, 70, 40));
  await touch('End');
  await rest();
  const [now] = await rects('.crop-frame');
  assert.deepEqual([Math.round(now!.x - was!.x), Math.round(now!.y - was!.y), await frame()], [70, 40, before]);
});

act('a finger takes a handle or the frame, and two of them zoom the canvas instead', async () => {
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const id = await begin();
  const one = await px();
  assert.equal((await rects('[data-grip="ne"]'))[0]!.width, 40);
  const corner = by(await hand('ne'), 17, -17);
  await touch('Start', corner);
  await touch('Move', by(corner, -20 * one, 10 * one));
  await touch('End');
  assert.deepEqual(await frame(), [12, 19, 88, 81], 'taken a little beside the square');
  const [at, scale] = [await middle('.crop-frame'), await js<number>('desk.canvas.scale()')];
  await touch('Start', at);
  await touch('Move', by(at, 30, 30));
  assert.notDeepEqual(await frame(), [12, 19, 88, 81]);
  await touch('Start', by(at, 30, 30), by(at, -40, -40));
  await touch('Move', by(at, 80, 80), by(at, -90, -90));
  await touch('End');
  await rest();
  assert.deepEqual([await frame(), await js<number>('desk.canvas.scale()') > scale, await beside(id) < 0.1], [[12, 19, 88, 81], true, true]);
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: false });
});

act('a picture that is put elsewhere takes the frame along on its way', async () => {
  const id = await begin();
  /** How far apart the two are at most, and how far they go, in the next half second. */
  const way = (move: string) => js<[number, number]>(`await (async () => { ${move}; let [most, last, far] = [0, null, 0];
    const middle = (at) => { const r = document.querySelector(at)?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; };
    for (let n = 0; n < 30; n++) { await new Promise((done) => { requestAnimationFrame(() => setTimeout(done)); });
      const [on, tile] = [middle('.crop-paper'), middle('.tile[data-id="${id}"]')]; if (!tile) continue;
      most = Math.max(most, Math.hypot(on[0] - tile[0], on[1] - tile[1])); if (last) far += Math.hypot(on[0] - last[0], on[1] - last[1]); last = on; } return [most, far]; })()`);
  for (const [what, move] of [['put down', `{ const [x, y] = store.get().open.layout.places['${id}']; store.place({ '${id}': [x + 60, y + 30] }); }`], ['put in order', `desk.canvas.arrange('column')`]] as const) {
    const [apart, far] = await way(move);
    assert.ok(apart < 1 && far > 100, `${what}: ${apart} px apart on a way of ${far} px`);
  }
  assert.equal(await js(IS_ON), true);
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
