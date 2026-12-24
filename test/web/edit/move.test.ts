/** The move tool with an area: the part goes along with the hand, the keys and the sliders, and the area with it. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import { act, js, page, press, see } from '../page.ts';
import { ALT, box, clickNumber, drag, isAsFirst, isFirst, now, pixel, range, SHIFT, slide, stage, stepsBack, valueOf } from './movestage.ts';

const [RED, GREEN, BLUE, GOLD, NONE] = [[200, 40, 40, 255], [40, 160, 60, 255], [50, 70, 200, 255], [210, 160, 40, 255], 0];
/** With a piece of the red field chosen, 40 px wide and 30 high. */
beforeEach(async () => { if (page) { await stage(); await js('stage.choose(40, 30, 80, 60)'); await page.sleep(40); } });

act('a drag carries the chosen part and the area, and is one step', async () => {
  await drag([[60, 45], [70, 60], [100, 80], [160, 75]]);
  assert.deepEqual([await box(), await pixel(140, 60), await pixel(179, 89)], [[140, 60, 180, 90], RED, RED]);
  assert.deepEqual([(await pixel(60, 45))[3], await pixel(39, 45), await pixel(180, 85)], [NONE, RED, GOLD]);
  await js('stage.work.undo()');
  assert.deepEqual([await box(), await js('stage.now().picture === stage.first.picture')], [[40, 30, 80, 60], true]);
  assert.equal(await stepsBack(), 1, 'all that is left is the choice of the area');
});

act('the table shows it while the hand still holds it, with Shift it goes straight', async () => {
  await drag([[60, 45], [120, 60], [164, 50]], { mods: SHIFT, holds: true });
  assert.deepEqual([await js('stage.shown(150, 40)'), await js('stage.shown(60, 45)'), await box()], [RED, [0, 0, 0, 0], [144, 30, 184, 60]]);
});

act('Escape in the middle of a drag gives everything back, and a click changes nothing', async () => {
  await drag([[60, 45], [120, 100]], { holds: true });
  await page.key('Escape');
  assert.deepEqual([await box(), await js('stage.now().picture === stage.first.picture')], [[40, 30, 80, 60], true]);
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 10, y: 10, button: 'left', clickCount: 1 });
  await drag([[60, 45], [60, 45]]);
  await drag([[60, 45], [90, 45], [60, 45]]);
  assert.equal(await stepsBack(), 1);
});

act('a part that is dragged over the edge is not cut off there, and nothing jumps', async () => {
  const place = () => js<number[]>(`((r) => [r.x + r.width / 2, r.y + r.height / 2].map(Math.round))(document.querySelector('.edit-sheet').getBoundingClientRect())`);
  const [size, middle] = [() => js('[stage.now().picture.width, stage.now().picture.height]'), await place()];
  await drag([[60, 45], [60, 25], [60, 5]]);
  // It is 30 high and now begins 10 px above the picture.
  assert.deepEqual([await size(), await box(), await pixel(60, 0), await place()], [[240, 180], [40, 0, 80, 30], RED, middle]);
  await js('stage.work.undo()');
  assert.deepEqual([await size(), await box()], [[240, 160], [40, 30, 80, 60]], 'one step takes both back');
  await slide('Phóng', 250);
  const [, top, , bottom] = (await box())!;
  const scale = await valueOf('Phóng');
  assert.ok(Math.abs(bottom! - top! - 0.3 * scale) <= 1, `${bottom! - top!} px high at ${scale}%`);
  for (let n = 0; n < 5; n++) await page.key('ArrowUp', { mods: 'shift' });
  assert.equal((await box())![3]! - (await box())![1]!, bottom! - top!, 'with the keys as well');
});

act('many drags are made from what was lifted at first', async () => {
  await drag([[60, 45], [100, 45]]);
  await drag([[100, 45], [160, 100]]);
  await drag([[160, 100], [60, 45]]);
  assert.deepEqual([await box(), await isAsFirst()], [[40, 30, 80, 60], true], 'back in its place nothing is missing');
  assert.equal(await stepsBack(), 4);
});

act('with Option a copy goes along, and what was there stays', async () => {
  await drag([[60, 45], [160, 115]], { mods: ALT });
  assert.deepEqual([await pixel(60, 45), await pixel(160, 115), await box()], [RED, RED, [140, 100, 180, 130]]);
  await drag([[160, 115], [160, 45]], { mods: ALT });
  assert.deepEqual([await pixel(60, 45), await pixel(160, 115), await pixel(160, 45)], [RED, RED, RED], 'a copy of the copy');
  await drag([[160, 45], [200, 45]]);
  assert.deepEqual([await pixel(160, 45), await pixel(200, 45)], [GREEN, RED], 'without it the last one is carried on');
});

act('arrow keys go by 1 px, with Shift by 10, and are one step as long as they follow each other', async () => {
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await page.key(key);
  await page.key('ArrowLeft', { mods: 'shift' });
  assert.deepEqual([await box(), await pixel(32, 31), (await pixel(79, 45))[3]], [[32, 31, 72, 61], RED, NONE]);
  await js('stage.work.undo()');
  assert.deepEqual(await box(), [40, 30, 80, 60]);
});

act('the sliders make it larger and turn it around its middle, each time the mouse takes one is a step', async () => {
  await slide('Phóng', 200);
  const scale = await valueOf('Phóng');
  assert.ok(Math.abs(scale - 200) < 5, `${scale}`);
  const [left, top, right, bottom] = (await box()) as [number, number, number, number];
  const off = [right - left - 40 * scale / 100, bottom - top - 30 * scale / 100, (left + right) / 2 - 60, (top + bottom) / 2 - 45];
  assert.ok(off.every((by) => Math.abs(by) <= 1), `${[left, top, right, bottom]}`);
  await slide('Xoay', 90);
  await slide('Xoay', 40);
  assert.deepEqual([await now('piece.scale'), await now('piece.turn')], [scale / 100, await valueOf('Xoay')]);
  await js('stage.work.undo()');
  await see(`document.querySelector('${range('Xoay').replaceAll('"', '\\"')}').valueAsNumber > 80`, 'the slider goes back too');
  assert.equal(await stepsBack(), 3);
  assert.ok(await isFirst());
});

act('two clicks on the number, or one with Shift, bring a slider back, and then every pixel is as it was', async () => {
  await slide('Xoay', 33);
  await slide('Phóng', 140);
  await clickNumber('Phóng', { count: 1 });
  assert.ok(await valueOf('Phóng') > 130, 'one click alone does nothing');
  await clickNumber('Phóng', { count: 2 });
  await clickNumber('Xoay', { mods: 'shift' });
  await page.sleep(50);
  assert.deepEqual([await valueOf('Phóng'), await valueOf('Xoay'), await box()], [100, 0, [40, 30, 80, 60]]);
  assert.ok(await isAsFirst());
});

act('after the mouse has let go of a slider the arrow keys move the part again', async () => {
  await slide('Xoay', 90);
  const turn = await valueOf('Xoay');
  const was = (await box())!;
  await page.key('ArrowRight');
  assert.deepEqual([await valueOf('Xoay'), await box()], [turn, [was[0]! + 1, was[1], was[2]! + 1, was[3]]]);
});

act('it is flipped in its place', async () => {
  // Half of it lies in the red field, half in the green one.
  await js('stage.work.undo(); stage.choose(100, 30, 140, 60)');
  await press('Lật ngang', '.edit-own:not([hidden])');
  assert.deepEqual([await pixel(101, 45), await pixel(138, 45), await box()], [GREEN, RED, [100, 30, 140, 60]]);
  await js('stage.work.undo(); stage.work.undo(); stage.choose(40, 70, 80, 90)');
  await press('Lật dọc', '.edit-own:not([hidden])');
  assert.deepEqual([await pixel(60, 71), await pixel(60, 88)], [BLUE, RED]);
});

act('without anything to move the person hears what to do', async () => {
  await js('stage.choose(0, 0, 15, 15)');
  await drag([[60, 45], [90, 45]]);
  await js('stage.work.step({ area: null })');
  await drag([[60, 45], [90, 45]]);
  assert.deepEqual(await js('stage.said'), ['Trong vùng này không có gì để dời.', 'Chưa có vùng nào để dời. Khoanh vùng (L) trước rồi kéo.']);
  assert.ok(await js('stage.now().picture === stage.first.picture'));
});
