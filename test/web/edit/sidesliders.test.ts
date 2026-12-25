/** The sliders for colours in a hand: what is seen meanwhile, one step for all of them, and the way back. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import { act, js, page, press, see, visible, words } from '../page.ts';
import { drag, pixel, slider, stage, valueOf } from './sidestage.ts';

const [CLAY, BLUE] = [[196, 121, 74, 255], [60, 90, 160, 255]];
const title = async () => (await words('.edit-title h3'))[0];
const steps = () => js<boolean[]>('[stage.work.canUndo(), stage.work.canRedo(), stage.work.isChanged()]');
/** Whether the white line around the area is drawn. */
const edge = () => js<boolean>(`document.querySelector('.edit-edge').checkVisibility({ visibilityProperty: true, opacityProperty: true })`);

beforeEach(async () => { if (page) await stage(); });

act('a slider shows its work while it is dragged, and is one step when it is let go', async () => {
  const letGo = await drag('Độ sáng', -30);
  const value = await valueOf('Độ sáng');
  assert.ok(value < -10, `the slider went along: ${value}`);
  assert.deepEqual(await pixel(30), [...CLAY.slice(0, 3).map((part) => Math.round(part * (1 + value / 100))), 255], 'it is seen at once');
  assert.deepEqual(await steps(), [false, false, false], 'but it is no step yet');
  await letGo();
  assert.deepEqual(await steps(), [true, false, true]);
  assert.deepEqual(await js('[stage.work.now().adjust.light, stage.work.now().adjust.from === stage.first]'), [value, true]);
  assert.deepEqual(await js('[...stage.first.data.slice(20 * 200 * 4 + 80, 20 * 200 * 4 + 84)]'), CLAY, 'the picture it began with is as it was');
});

act('all sliders together are one step, each from the picture as it was before the first', async () => {
  for (const label of ['Độ sáng', 'Bão hoà', 'Tông màu']) await (await drag(label, 25))();
  assert.equal(await js('stage.work.now().adjust.from === stage.first'), true);
  await js('stage.work.undo()');
  assert.deepEqual([await steps(), await pixel(30)], [[false, true, false], CLAY]);
  assert.deepEqual(await Promise.all(['Độ sáng', 'Bão hoà', 'Tông màu'].map(valueOf)), [0, 0, 0], 'the sliders go back too');
  await js('stage.work.redo()');
  assert.ok(await valueOf('Tông màu') > 20, 'and forth');
});

act('“Đặt lại” is there while something is set, and leaves nothing behind', async () => {
  assert.deepEqual(await words('.edit-title button'), []);
  await (await drag('Tương phản', 30))();
  await press('Đặt lại', '.edit-side');
  assert.deepEqual([await steps(), await pixel(30), await valueOf('Tương phản')], [[false, false, false], CLAY, 0]);
  assert.deepEqual(await words('.edit-title button'), []);
  assert.equal(await js(`document.activeElement.matches(${JSON.stringify(slider('Độ sáng'))})`), true, 'the keyboard stays with the sliders');
  // Taken back and brought again, the step can only be followed by another one.
  await (await drag('Tương phản', 30))();
  await js('stage.work.undo(); stage.work.redo()');
  await see(`${visible('.edit-title button')}.length === 1`, 'the button is back');
  await (await drag('Độ sáng', 20))();
  await press('Đặt lại', '.edit-side');
  assert.deepEqual([await pixel(30), await valueOf('Tương phản'), await valueOf('Độ sáng')], [CLAY, 0, 0]);
  await js('stage.work.undo()');
  assert.ok(await valueOf('Tương phản') > 10, 'also “Đặt lại” can be taken back then');
});

act('a slider that comes back to where it was is no step, and not held any more', async () => {
  await js('stage.area(60, 100)');
  const middle = await js<number[]>(`(() => { const r = document.querySelector(${JSON.stringify(slider('Độ sáng'))}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await drag('Độ sáng', 30);
  assert.equal(await edge(), false);
  // The browser says no “change” here: the value is the one it began with.
  for (const [type, buttons] of [['mouseMoved', 1], ['mouseReleased', 0]] as const) await page.send('Input.dispatchMouseEvent', { type, x: middle[0], y: middle[1], button: 'left', buttons, clickCount: 1 });
  await page.sleep(60);
  assert.deepEqual([await valueOf('Độ sáng'), await steps(), await pixel(80), await edge()], [0, [true, false, false], BLUE, true]);
});

act('Escape gives a slider up for good, also while the mouse still has it and goes on', async () => {
  const letGo = await drag('Độ sáng', 30);
  await page.key('Escape');
  assert.deepEqual([await valueOf('Độ sáng'), await pixel(30)], [0, CLAY]);
  const [x, y] = await js<number[]>(`(() => { const r = document.querySelector(${JSON.stringify(slider('Độ sáng'))}).getBoundingClientRect(); return [r.right - 12, r.y + r.height / 2]; })()`);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'left', buttons: 1 });
  await page.sleep(60);
  assert.deepEqual([await valueOf('Độ sáng'), await pixel(30)], [0, CLAY]);
  await letGo();
  assert.deepEqual([await valueOf('Độ sáng'), await pixel(30), await steps()], [0, CLAY, [false, false, false]]);
  await (await drag('Độ sáng', 30))();
  assert.deepEqual(await steps(), [true, false, true], 'the next hand on it counts');
});

act('with an area only that changes, and its line is out of the way until the hand lets go', async () => {
  assert.equal(await title(), 'Chỉnh màu cả ảnh');
  await js('stage.area(60, 100)');
  await page.sleep(60);
  assert.deepEqual([await title(), await edge()], ['Chỉnh màu trong vùng chọn', true]);
  const letGo = await drag('Bão hoà', -80);
  assert.equal(await edge(), false);
  const [red, green, blue] = await pixel(80);
  assert.ok(blue! - red! < 60 && green! > 80, `the blue has less colour: ${[red, green, blue]}`);
  assert.deepEqual([await pixel(30), await pixel(59), await pixel(100)], [CLAY, CLAY, [240, 210, 170, 255]]);
  await letGo();
  assert.equal(await edge(), true);
  await js('stage.area(20, 60)');
  await page.sleep(60);
  assert.deepEqual([await valueOf('Bão hoà'), (await pixel(80))[0]], [0, red], 'another area begins anew on what is there');
});

act('the rim that the wand stops short of changes as well: no line of the old colour stays around the area', async () => {
  await js(`{ stage.area(62, 98); const { byWand } = await import('/web/edit/mask.js'); const { mask } = stage.work.now().area; byWand(mask, () => mask); }`);
  await page.sleep(60);
  const letGo = await drag('Bão hoà', -80);
  const [inside, rim, beyond] = [await pixel(80), await pixel(61), await pixel(60)];
  await letGo();
  assert.notDeepEqual(inside, BLUE);
  assert.deepEqual([rim, beyond], [inside, BLUE]);
});

act('an edge that a person made soft stays as soft as it is, also when the wand added something to it', async () => {
  // The share of the area goes down over four columns.
  await js(`{ const { byWand } = await import('/web/edit/mask.js'); const share = (x) => (x < 62 || x > 100 ? 0 : x < 96 ? 255 : 255 - 51 * (x - 95));
    const soft = () => ({ data: Uint8ClampedArray.from({ length: 200 * 140 }, (_, p) => share(p % 200)), width: 200, height: 140 });
    const mask = soft(); byWand(mask, () => mask); stage.work.step({ area: { mask, seeds: [], before: soft() } }); }`);
  await page.sleep(60);
  const letGo = await drag('Bão hoà', -80);
  const blue = await js<number[]>('[80, 96, 97, 98, 99].map((x) => stage.pixel(x, 70)[2])');
  await letGo();
  assert.ok(blue.every((one, n) => !n || one > blue[n - 1]!), `it goes over step by step: ${blue}`);
});

act('Escape gives a slider back that is still held, and does not close the window', async () => {
  const letGo = await drag('Tông màu', 40);
  assert.notDeepEqual(await pixel(80), BLUE);
  await page.key('Escape');
  assert.deepEqual([await pixel(80), await valueOf('Tông màu'), await js(`document.querySelector('dialog.edit').open`)], [BLUE, 0, true]);
  await letGo();
  assert.deepEqual(await steps(), [false, false, false]);
});

act('the arrow keys move a slider by one, and many presses are one step', async () => {
  await js(`document.querySelector(${JSON.stringify(slider('Độ sáng'))}).focus()`);
  for (let n = 0; n < 5; n++) await page.key('ArrowRight');
  assert.deepEqual([await valueOf('Độ sáng'), (await pixel(30))[0]], [5, Math.round(196 * 1.05)]);
  await js('stage.work.undo()');
  assert.deepEqual(await steps(), [false, true, false]);
});
