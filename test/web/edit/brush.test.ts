/** What a hand does with the brush in the window for touching up. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import {
  act, bar, canUndo, colour, colourAt, COMMAND, drawn, edit, hand, inHand, js, open, page, paint, see, set, setColour, settings, spot, sum, take, tick, told,
} from './brushpage.ts';

const INK = [47, 111, 176, 255];
beforeEach(async () => { if (page) { await open(); await setColour('#2f6fb0'); await set('brush', 'Độ cứng', 100); } });

act('a stroke is one step, exactly in the colour of the field, and can be taken back', async () => {
  const before = await sum();
  assert.equal(await inHand(), 'brush');
  await paint([[100, 260], [130, 280], [200, 280]]);
  assert.deepEqual([await colourAt(100, 260), await colourAt(165, 271)], [INK, INK]);
  assert.notDeepEqual(await colourAt(165, 267), INK, 'the brush is 22 px wide');
  assert.equal(await canUndo(), true);
  const after = await sum();
  await page.key('z', COMMAND);
  assert.deepEqual([await sum() === before, await canUndo()], [true, false]);
  await page.key('z', { mods: [COMMAND.mods, 'shift'] });
  assert.equal(await sum(), after);
});

act('Escape in the middle gives the stroke up, and the window stays', async () => {
  const before = await sum();
  await hand('Pressed', [100, 260]);
  await hand('Moved', [200, 260]);
  await drawn();
  assert.deepEqual(await colourAt(150, 260), INK, 'it shows while the hand moves');
  await page.key('Escape');
  assert.deepEqual([await sum() === before, await canUndo(), await js(`document.querySelector('dialog.edit').open`)], [true, false, true]);
  await hand('Moved', [220, 300]);
  await hand('Released', [220, 300]);
  await drawn();
  assert.deepEqual([await sum() === before, await canUndo()], [true, false], 'the rest of that press does nothing');
});

act('a press without moving is one dab, and what changes nothing is no step', async () => {
  await paint([[150, 260]]);
  assert.deepEqual([await colourAt(150, 260), await canUndo()], [INK, true]);
  await page.key('z', COMMAND);
  await paint([[2, 2]]);
  assert.equal(await canUndo(), false);
  assert.match(await told(), /trong suốt.*Bỏ dấu ở Khoá vùng trong suốt/);
  await tick('brush', 'Khoá vùng trong suốt');
  await paint([[14, 14]]);
  assert.deepEqual([await colourAt(14, 14), await canUndo()], [INK, true]);
});

act('Shift and a press draws a straight line from where the last stroke ended, Shift while painting keeps it level', async () => {
  await paint([[90, 220], [90, 240]]);
  await paint([[210, 300]], { mod: 'shift' });
  assert.deepEqual([await colourAt(150, 270), await colourAt(210, 300)], [INK, INK]);
  assert.notDeepEqual(await colourAt(210, 240), INK);
  await page.key('z', COMMAND);
  await hand('Pressed', [80, 280]);
  await hand('Moved', [150, 286], { mod: 'shift' });
  await hand('Moved', [220, 320], { mod: 'shift' });
  await hand('Released', [220, 320], { mod: 'shift' });
  await drawn();
  assert.deepEqual([await colourAt(150, 280), await colourAt(220, 280)], [INK, INK]);
  assert.notDeepEqual(await colourAt(220, 320), INK);
});

act('with Option the brush takes up the colour under it and stays in hand', async () => {
  const before = await sum();
  const [red, green, blue] = await colourAt(107, 185);
  const isThat = (hex: string) => [red!, green!, blue!].every((part, c) => Math.abs(part - parseInt(hex.slice(1 + 2 * c, 3 + 2 * c), 16)) <= 2);
  const option = (type: 'rawKeyDown' | 'keyUp') =>
    page.send('Input.dispatchKeyEvent', { type, key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18, modifiers: type === 'keyUp' ? 0 : 1 });
  await option('rawKeyDown');
  await hand('Over', [150, 330], { mod: 'alt' });
  await see(`document.querySelector('.edit-ring').hidden`, 'no ring while a colour is taken');
  await hand('Pressed', [150, 330], { mod: 'alt' });
  await hand('Moved', [107, 185], { mod: 'alt' });
  await drawn();
  assert.ok(isThat(await colour()), `it goes on with the hand: ${await colour()}`);
  await hand('Released', [107, 185], { mod: 'alt' });
  await option('keyUp');
  await see(`!document.querySelector('.edit-ring').hidden`, 'the ring is back');
  assert.deepEqual([await inHand(), await canUndo(), await sum() === before], ['brush', false, true]);
});

act('[ ] { } and digits change the brush, also right after a slider was used, and not in the middle of a stroke', async () => {
  for (const key of [']', '[', '[', '{', '{', '4']) await page.key(key, /[{}]/.test(key) ? { mods: 'shift' } : {});
  assert.deepEqual(await settings('brush'), [19, 80, 40]);
  await page.click(`.edit-own[data-tool="brush"] input[aria-label="Cỡ"]`);
  const [size] = await settings('brush');
  await page.key(']');
  assert.ok((await settings('brush'))[0]! > size!);
  await hand('Pressed', [100, 260]);
  for (const key of ['[', '7', 'e', 'z']) await page.key(key, key === 'z' ? COMMAND : {});
  await hand('Moved', [160, 260]);
  await hand('Released', [160, 260]);
  await drawn();
  assert.deepEqual([(await settings('brush'))[2], await inHand(), await canUndo()], [40, 'brush', true]);
});

act('the ring is as large as the brush at every zoom, and a tiny one is a cross', async () => {
  /** How wide it is in px of the picture, and where its middle is. */
  const ring = () => js<number[]>(`(() => {
    const [r, sheet] = ['.edit-ring', '.edit-sheet'].map((at) => document.querySelector(at).getBoundingClientRect());
    return [(r.width / sheet.width) * document.querySelector('.edit-sheet canvas').width, r.x + r.width / 2, r.y + r.height / 2]; })()`);
  /** The cursor of the browser, and whether the ring is to be seen. */
  const sight = () => js<[string, boolean]>(`[document.querySelector('.edit-table').style.cursor, !document.querySelector('.edit-ring').hidden]`);
  for (const key of ['', '=', '=']) {
    if (key) { await page.key(key, COMMAND); await drawn(); }
    await hand('Over', [150, 220]);
    await drawn();
    const [[width, x, y], at] = [await ring(), await spot([150, 220])];
    assert.ok(Math.abs(width! - 22) < 0.4 && Math.abs(x! - at[0]) < 1 && Math.abs(y! - at[1]) < 1, `${width} px wide at ${x}, ${y}`);
  }
  assert.deepEqual(await sight(), ['none', true]);
  await set('brush', 'Cỡ', 1);
  await page.move(...await spot([152, 220]));
  await drawn();
  assert.deepEqual(await sight(), ['crosshair', false]);
});

act('a pen that is pressed lightly paints thinner', async () => {
  await set('brush', 'Cỡ', 40);
  await paint([[90, 260], [200, 260]], { pen: 0.1 });
  assert.deepEqual(await colourAt(150, 260), INK);
  assert.notDeepEqual(await colourAt(150, 270), INK);
  await paint([[90, 300], [200, 300]], { pen: 1 });
  assert.deepEqual(await colourAt(150, 316), INK);
});

act('each tool keeps how it was set, also when the window was closed in between', async () => {
  await set('brush', 'Cỡ', 61);
  await tick('brush', 'Chỉ đổi màu, giữ sáng tối');
  await take('e');
  await page.key('3');
  await page.key('Escape');
  await see(`!document.querySelector('dialog.edit')`, 'the window is closed');
  await edit('v1x0');
  assert.deepEqual([await settings('brush'), await settings('eraser'), await settings('stamp')], [[61, 100, 100], [24, 80, 30], [30, 40, 100]]);
  assert.equal(await bar(), 'Cọ Cỡ 61 Độ cứng 100% Độ phủ 100% Chỉ đổi màu, giữ sáng tối Khoá vùng trong suốt');
  assert.deepEqual(await js(`[...document.querySelectorAll('.edit-own[data-tool="brush"] .edit-tick input')].map((one) => one.checked)`), [true, true]);
});
