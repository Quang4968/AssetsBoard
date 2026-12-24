/** The two pictures under the line: what is seen of each, looking at details, and how they lie on each other. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sheetsFor } from '../../../src/web/panels/comparetable.ts';
import { variant } from '../app/fake.ts';
import { act, compare, holdSpace, js, letGo, open, page, plain, press, rect, says, see, seen, type Rect } from './comparepage.ts';

const COMMAND = { mods: process.platform === 'darwin' ? 'meta' : 'ctrl' };
/** Where the line is, in percent of the frame, as the page draws it and as a screen reader hears it. */
const line = async () => {
  const [frame, one] = [await rect('.compare-table'), await rect('.compare-line')];
  const at = Math.round((1000 * (one.x + one.width / 2 - frame.x)) / frame.width) / 10;
  assert.equal(String(Math.round(at)), await js(`document.querySelector('.compare-line').ariaValueNow`));
  return at;
};
const pictures = async () => [await rect('.older img'), await rect('.newer img')] as [Rect, Rect];
/** A point of the frame, from 0 to 1, in the window. */
const spot = async (x: number, y: number): Promise<[number, number]> => { const frame = await rect('.compare-table'); return [frame.x + x * frame.width, frame.y + y * frame.height]; };
const near = (a: number, b: number, what: string, by = 0.6) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`);

/** Red on the left of the line, blue on its right: plain pictures as wide as the frame is not. */
async function begin(): Promise<void> {
  await open();
  await plain({ v2x0: '#f00', v2x1: '#00f' });
  await compare('v2x1');
  await see(`[...document.querySelectorAll('.compare img')].every((one) => one.naturalWidth === 800)`, 'the whole files');
}

act('the line begins in the middle and goes where the pointer is as long as it is pressed, also from outside the frame', async () => {
  await begin();
  assert.deepEqual([await line(), await seen([0.45, 0.3], [0.55, 0.3])], [50, ['red', 'blue']]);
  const [from, to, out] = [await spot(0.5, 0.5), await spot(0.3, 0.8), await spot(-0.2, 0.5)];
  await page.move(...await spot(0.8, 0.5));
  assert.equal(await line(), 50, 'not pressed');
  await page.drag(...from, ...to);
  assert.deepEqual([await line(), await seen([0.25, 0.3], [0.35, 0.3])], [30, ['red', 'blue']]);
  await page.drag(...to, ...out);
  assert.deepEqual([await line(), await seen([0.2, 0.3])], [0, ['blue']]);
  await page.click(...await spot(0.7, 0.2));
  assert.equal(await line(), 70);
  await page.click(...await spot(0.2, 0.2), { button: 'right' });
  assert.equal(await line(), 70, 'the other button is not for it');
});

act('arrows move the line a little, with Shift less, Home and End to its ends', async () => {
  await begin();
  const steps = [['ArrowLeft', {}, 46], ['ArrowLeft', { mods: 'shift' }, 45], ['ArrowRight', {}, 49], ['ArrowRight', { mods: 'shift' }, 50], ['End', {}, 100], ['ArrowRight', {}, 100], ['Home', {}, 0], ['ArrowLeft', {}, 0]] as const;
  for (const [key, how, at] of steps) { await page.key(key, how); assert.equal(await line(), at, `${key} ${JSON.stringify(how)}`); }
  // Also after the mouse was on a button and in the frame.
  await press('Chốt bản này', '.compare');
  await page.click(...await spot(0.5, 0.5));
  await page.key('ArrowRight');
  assert.equal(await line(), 54);
});

act('as long as the space bar is down only the picture on the right is there, and it never presses a button', async () => {
  await begin();
  await press('Chốt bản này', '.compare');
  const before = await says();
  for (let n = 0; n < 3; n++) await holdSpace();
  assert.deepEqual(await seen([0.25, 0.3], [0.5, 0.3], [0.75, 0.3]), ['blue', 'blue', 'blue']);
  await letGo();
  assert.deepEqual([await seen([0.25, 0.3], [0.75, 0.3]), await says(), await line()], [['red', 'blue'], before, 50]);
  // Another window comes to the front, and the key is let go over there.
  await holdSpace();
  await js(`document.activeElement.blur()`);
  assert.deepEqual(await seen([0.25, 0.3]), ['red']);
  await letGo();
  // With Tab a button gets the keyboard, and then the key is for it.
  await js(`document.querySelector('.compare-side:last-child button').focus()`);
  await page.key(' ');
  assert.notDeepEqual(await says(), before);
});

act('both pictures are zoomed and moved as one around the pointer, never out of the frame, and a double click shows them whole', async () => {
  await begin();
  const whole = await pictures();
  const at = await spot(0.4, 0.3);
  await page.wheel(...at, 0, -200, COMMAND);
  const [older, newer] = await pictures();
  assert.ok(older.width > whole[0].width * 1.15, `${whole[0].width} px before, ${older.width} now`);
  assert.deepEqual(older, newer);
  // The point under the pointer is the same one as before.
  near((at[0] - older.x) / older.width, (at[0] - whole[0].x) / whole[0].width, 'across', 0.002);
  near((at[1] - older.y) / older.height, (at[1] - whole[0].y) / whole[0].height, 'down', 0.002);
  for (let n = 0; n < 4; n++) await page.pinch(...at, -40);
  assert.equal(await line(), 50, 'the line stays');
  const [large] = await pictures();
  await page.wheel(...at, 60, 30);
  const [moved] = await pictures();
  near(moved.x, large.x - 60, 'to the left');
  near(moved.y, large.y - 30, 'and up');
  // The hand moves them with the middle button, or while the space bar is down.
  await page.drag(...at, at[0] + 25, at[1] + 20, { button: 'middle' });
  await holdSpace();
  await page.drag(...at, at[0] + 35, at[1] + 10);
  await letGo();
  near((await pictures())[1].x, large.x, 'back again');
  near((await pictures())[1].y, large.y, 'and down');
  assert.equal(await line(), 50, 'the line was not meant');
  for (let n = 0; n < 12; n++) await page.wheel(...at, 900, 900);
  const [frame, [end]] = [await rect('.compare-table'), await pictures()];
  near(end.bottom, frame.bottom, 'the lower edge of the picture is at the end of the frame', 40);
  await page.click(...await spot(0.2, 0.2), { count: 1 });
  await page.click(...await spot(0.2, 0.2), { count: 2 });
  assert.deepEqual([await pictures(), await line()], [whole, 50]);
  await page.wheel(...at, 0, 400, COMMAND);
  assert.deepEqual(await pictures(), whole, 'and no smaller than that');
  await page.key('=', COMMAND);
  assert.notDeepEqual(await pictures(), whole);
  await page.key('0', COMMAND);
  assert.deepEqual(await pictures(), whole);
});

act('the pictures lie on the ground that the canvas has', async () => {
  await begin();
  const ground = () => js<string[]>(`['.compare-table', '.tile[data-id="v2x0"]'].map((at) => getComputedStyle(document.querySelector(at)).backgroundColor)`);
  assert.match(await js(`getComputedStyle(document.querySelector('.compare-table')).backgroundImage`), /^repeating-conic-gradient/);
  for (const [backdrop, colour] of [['white', '255, 255, 255'], ['grey', '140, 140, 140'], ['dark', '23, 23, 26'], ['warm', '199, 159, 116']]) {
    await js(`store.setView({ backdrop: '${backdrop}' })`);
    assert.deepEqual(await ground(), [`rgb(${colour})`, `rgb(${colour})`]);
  }
});

test('what a person made out of a picture is shown as large as that one, what was drawn anew fills the frame', () => {
  const size = (width: number, height: number, more = {}) => variant(`${width}`, { width, height, ...more });
  const old = size(400, 500);
  assert.deepEqual(sheetsFor([old, size(200, 450, { parent: '400' })]), Array(2).fill({ width: 400, height: 500 }), 'cut out of it');
  assert.deepEqual(sheetsFor([old, size(380, 520, { parent: '400', requestId: 'R001' })]), Array(2).fill({ width: 400, height: 520 }), 'only a part was drawn anew');
  const large = size(1000, 1200, { parent: '400', requestId: 'R001' });
  assert.deepEqual(sheetsFor([old, large]), [old, large]);
  const hat = size(400, 625, { parent: '400', requestId: 'R001' });
  assert.deepEqual(sheetsFor([old, hat], true), Array(2).fill({ width: 400, height: 625 }), 'a hat was drawn over its upper edge');
  assert.deepEqual(sheetsFor([old, size(200, 450)]).map(({ width }) => width), [400, 200], 'another picture that somebody brought');
});

act('a version that was touched up lies on its original so that both show the same, also when it lost some of its edge', async () => {
  await open();
  // The drawn files are smaller than the board says: the first copy is as large as it says.
  const [first, touched, cut] = await js<string[]>(`{ const whole = await store.openPicture('v0x0'); window.first = await store.addTouchedUp('v0x0', whole, false);
    const picture = await store.openPicture(first); const { data, width } = picture;
    for (let y = 0; y < picture.height; y++) for (let x = 0; x < width; x++) if (x < 40 || y < 110) data.fill(0, (y * width + x) * 4, (y * width + x) * 4 + 4);
    window.touched = await store.addTouchedUp(first, picture, false); window.cut = await store.cropPicture(first, { left: 90, top: 150, right: 190, bottom: 330 }); }; [first, touched, cut]`);
  for (const [id, left, top] of [[touched!, null, null], [cut!, 90, 150]] as const) {
    await compare(first!, id);
    await see(`document.querySelector('.newer img').style.left !== '' && document.querySelector('.newer img').complete`, 'the pictures');
    const all = await js<{ width: number; height: number }[]>(`['${first}', '${id}'].map((id) => store.get().open.items[0].variants.find((one) => one.id === id)).map(({ width, height }) => ({ width, height }))`);
    const sized = async () => { const [a, b] = await pictures(); return { by: a.width / all[0]!.width, other: b.width / all[1]!.width, x: b.x - a.x, y: b.y - a.y }; };
    // Trimmed at the right and below nothing went away: the right lower corners lie on each other.
    const [x, y] = [left ?? all[0]!.width - all[1]!.width, top ?? all[0]!.height - all[1]!.height];
    for (let n = 0; n < 40 && Math.abs((await sized()).x - x * (await sized()).by) > 1; n++) await page.sleep(50);
    const { by, other, x: across, y: down } = await sized();
    near(by, other, 'a px of one is as large as a px of the other', 0.001);
    near(across, x * by, 'across');
    near(down, y * by, 'down');
  }
});
