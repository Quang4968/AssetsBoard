/** The stamp, the eraser, bringing back what was lost, and the tool that takes up a colour. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import { act, bar, canUndo, colour, colourAt, COMMAND, drawn, hand, inHand, js, open, page, paint, set, setColour, sum, take, told } from './brushpage.ts';

const [RED, GREEN] = [[224, 16, 16, 255], [16, 176, 32, 255]];
beforeEach(async () => { if (page) await open(); });
const isNear = (one: number[], other: number[], most: number) => one.every((part, c) => Math.abs(part - other[c]!) <= most);
/** A blue cross of the stamp has its middle over this point of the picture. */
const isMarked = (x: number, y: number) => js<boolean>(`(() => {
  const [paper, over] = ['.edit-sheet canvas', '.edit-over'].map((at) => document.querySelector(at));
  const [sheet, table] = [paper, over].map((one) => one.getBoundingClientRect());
  const [left, top] = [sheet.x - table.x + (${x} * sheet.width) / paper.width, sheet.y - table.y + (${y} * sheet.height) / paper.height];
  const [red, green, blue, alpha] = over.getContext('2d').getImageData(Math.round(left), Math.round(top), 1, 1).data;
  return alpha > 200 && blue > red + 60;
})()`);

act('the stamp says what to do, takes with Option and copies from there, always as far away', async () => {
  await set('brush', 'Độ cứng', 100);
  await setColour('#e01010');
  await paint([[90, 260]]);
  await setColour('#10b020');
  await paint([[90, 300]]);
  await take('s');
  await set('stamp', 'Độ cứng', 100);
  assert.match(await bar(), /Giữ (Option|Alt) bấm vào chỗ muốn chép vân, rồi tô$/);
  await paint([[90, 260]], { mod: 'alt' });
  assert.match(await bar(), /Tô để chép vân từ chỗ đã lấy$/);
  assert.equal(await isMarked(90, 260), true, 'a cross where it takes from');
  await hand('Pressed', [170, 260]);
  await hand('Moved', [170, 280]);
  await drawn();
  assert.deepEqual([await isMarked(90, 260), await isMarked(90, 280)], [true, true], 'a second one goes along');
  await hand('Released', [170, 280]);
  await drawn();
  assert.deepEqual([await colourAt(170, 260), await isMarked(90, 280)], [RED, false]);
  await paint([[170, 300]]);
  assert.deepEqual(await colourAt(170, 300), GREEN, 'the next stroke keeps the distance');
  await paint([[90, 300]], { mod: 'alt' });
  await hand('Pressed', [200, 230]);
  await page.key('Escape');
  await hand('Released', [200, 230]);
  await paint([[210, 340]]);
  assert.deepEqual(await colourAt(210, 340), GREEN, 'a stroke that was given up says nothing about the distance');
});

act('somebody who paints with the stamp at once hears that the spot was taken, and what to do now', async () => {
  const first = await sum();
  await take('s');
  await paint([[150, 260]]);
  assert.match(await told(), /^Đã lấy vân ở chỗ này\. Giờ tô lên chỗ cần che\. .* giữ (Option|Alt) rồi bấm\.$/);
  assert.deepEqual([await sum() === first, await canUndo()], [true, false]);
});

act('the place the stamp takes from goes along when a part that is moved over the edge makes the picture larger', async () => {
  await take('s');
  await paint([[90, 300]], { mod: 'alt' });
  await take('l');
  await paint([[60, 20], [250, 20], [250, 140], [60, 140], [60, 20]]);
  await take('v');
  await paint([[150, 100], [150, 60], [150, 20]]);
  const more = await js<number>(`(document.querySelector('.edit-sheet canvas').height - 400) / 2`);
  await take('s');
  assert.ok(more > 10, `${more} px more above and below`);
  assert.deepEqual([await isMarked(90, 300 + more), await isMarked(90, 300)], [true, false]);
  await page.key('z', COMMAND);
  await drawn();
  assert.equal(await isMarked(90, 300), true, 'and back again');
});

act('the eraser makes a hole, and it comes back from the picture at opening or from another version', async () => {
  const [first, middle] = [await sum(), await colourAt(150, 260)];
  await take('e');
  await set('eraser', 'Độ cứng', 100);
  await paint([[120, 260], [180, 260]]);
  assert.equal((await colourAt(150, 260))[3], 0);
  await take('y');
  await set('restore', 'Độ cứng', 100);
  assert.match(await bar(), /Lấy từ Ảnh lúc mở Bản 2$/);
  await paint([[100, 260], [200, 260]]);
  assert.deepEqual([await colourAt(150, 260), await sum() === first], [middle, true], 'byte for byte');
  await js(`{ const list = document.querySelector('.edit-own[data-tool="restore"] select'); list.selectedIndex = 1; list.dispatchEvent(new Event('change')); }`);
  await paint([[150, 260]]);
  const other = await colourAt(150, 260);
  assert.ok(!isNear(other, middle, 20) && other[3] === 255, `the other version has another colour: ${other}`);
  await page.key('z', COMMAND);
  assert.deepEqual(await colourAt(150, 260), middle);
});

act('the tool for colours gives the brush back only when it was in hand before', async () => {
  await take('i');
  const first = await colour();
  await hand('Pressed', [150, 330]);
  await page.key('Escape');
  await hand('Released', [150, 330]);
  assert.deepEqual([await colour(), await inHand()], [first, 'pick'], 'given up, it is the colour from before');
  await hand('Pressed', [150, 330]);
  await hand('Moved', [107, 185]);
  await drawn();
  const [taken, there] = [(await colour()).match(/\w\w/g)!.map((part) => parseInt(part, 16)), await colourAt(107, 185)];
  assert.ok(isNear(taken, there, 2), `it goes on with the hand: ${taken}, not ${there}`);
  await hand('Released', [107, 185]);
  await drawn();
  assert.equal(await inHand(), 'brush');
  await take('e');
  await take('i');
  await paint([[150, 330]]);
  assert.equal(await inHand(), 'pick');
  const before = await colour();
  await paint([[2, 2]]);
  assert.deepEqual([await colour(), await told(), await canUndo()], [before, 'Chỗ này không có màu để lấy.', false]);
});

act('only the chosen part takes paint, and beside it the window says why nothing happens', async () => {
  const came = await js(`await (async () => {
    const [{ strokeTools }, { createWork }] = await Promise.all(['brush', 'work'].map((name) => import('/web/edit/' + name + '.js')));
    const picture = { data: new Uint8ClampedArray(60 * 60 * 4).fill(255), width: 60, height: 60 };
    const mask = { data: new Uint8ClampedArray(3600).map((_, n) => (n % 60 < 30 ? 255 : 0)), width: 60, height: 60 };
    const look = { picture, area: { mask, seeds: [], before: null }, words: [], sources: [{ name: 'Ảnh lúc mở', picture, made: picture }], piece: null, adjust: null, tilt: null };
    const [told, steps] = [[], []];
    const work = createWork(look, () => { steps.push(work.now()); });
    const table = { show() {}, redraw() {}, scale: () => 1 };
    const [brush] = strokeTools({ work, table, tool: () => 'brush', colour: () => '#e01010', paint() {}, say: (text) => told.push(text) });
    const mouse = { pointerType: 'mouse', pressure: 0.5, shiftKey: false, altKey: false };
    for (const [from, to] of [[{ x: 10, y: 30 }, { x: 55, y: 30 }], [{ x: 45, y: 10 }, { x: 55, y: 10 }]]) {
      const hold = brush.press(from, mouse);
      hold.move(to, mouse);
      hold.up(mouse);
    }
    const at = (x, y) => [...work.now().picture.data.subarray((y * 60 + x) * 4, (y * 60 + x) * 4 + 4)];
    return [at(20, 30), at(40, 30), steps.length, told];
  })()`);
  assert.deepEqual(came, [RED, [255, 255, 255, 255], 1, ['Chỉ sửa được trong vùng đang chọn. Bấm Bỏ chọn để sửa chỗ khác.']]);
});
