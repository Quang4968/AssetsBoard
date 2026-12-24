/** What can be done with a chosen part: the row of buttons over the lower edge of the table, the ways to change the area, and the keys. */
import assert from 'node:assert/strict';
import {
  act, around, bar, BLUE, BUTTON, chosen, click, COMMAND, frames, hasArea, HEM, isOpen, js, NOTHING, open, page, pixel, press, RED, see, steps, told,
} from './areapage.ts';

/** The blue cloth is chosen with the wand. */
const start = async (size?: [number, number]) => { await open(undefined, size); await page.key('w'); await click(BLUE); };
const versions = () => js<string[]>(`store.get().open.items[0].variants.map(({ id }) => id)`);
const key = async (name: string, ...mods: string[]) => { await page.key(name, { mods }); await frames(); };
const inWindow = () => js<boolean>(`document.querySelector('dialog.edit').contains(document.activeElement)`);

act('the row is there with any tool in hand, as long as there is an area', async () => {
  await start();
  for (const tool of ['v', 'l', 'b', 's', 'e', 'y', 't', 'i']) { await key(tool); assert.equal(await hasArea(), true, tool); }
  await press('Bỏ chọn', '.edit');
  await frames();
  assert.deepEqual([await hasArea(), await steps()], [false, 2]);
});

act('the part gets the colour in hand, its stitches and the rest stay, and one step takes it back', async () => {
  await start();
  const colour = await js<string>(`getComputedStyle(document.querySelector('.area-row i')).backgroundColor`);
  const [before, gold] = [await pixel(BLUE), await pixel(BUTTON)];
  await press('Đổi sang màu này', '.edit');
  await frames();
  const now = await pixel(BLUE);
  assert.ok(now.slice(0, 3).every((part, c) => Math.abs(part - Number(colour.match(/\d+/g)![c])) < 4), `${now} is not ${colour}`);
  assert.deepEqual([await pixel(BUTTON), await pixel(RED), await hasArea()], [gold, [200, 40, 40, 255], true]);
  await key('z', COMMAND);
  assert.deepEqual([await pixel(BLUE), await hasArea()], [before, true]);
});

act('clearing takes the stitches along and lets go of the area, with the button, Delete or Backspace', async () => {
  await start();
  for (const clear of [() => press('Xoá phần trong vùng', '.edit'), () => key('Delete'), () => key('Backspace')]) {
    await clear();
    await frames();
    assert.deepEqual([(await pixel(BLUE))[3], (await pixel(BUTTON))[3], (await pixel(HEM))[3], await hasArea()], [0, 0, 255, false]);
    await key('z', COMMAND);
    assert.deepEqual([(await pixel(BLUE))[3], await hasArea()], [255, true]);
  }
});

act('taken out the part lies beside the picture as a new version, and the window stays as it was', async () => {
  await start();
  const before = await versions();
  await press('Tách thành ảnh riêng', '.edit');
  await see(`document.querySelector('.edit-told').textContent.startsWith('Đã tách')`, 'it says so');
  assert.equal(await told(), 'Đã tách thành ảnh riêng, nằm cạnh ảnh gốc trên canvas (bản 3 của “Gấu bông”).');
  const [own] = (await versions()).filter((id) => !before.includes(id));
  const { parent, state, width, height } = await js<any>(`store.get().open.items[0].variants.at(-1)`);
  // As large as the blue cloth without its hem, and one px of air on every side.
  assert.deepEqual([parent, state, Math.abs(width - 162) <= 2, Math.abs(height - 162) <= 2], ['v0x0', 'new', true, true], `${width} × ${height}`);
  assert.deepEqual([await isOpen(), await hasArea(), (await pixel(BLUE))[3], await steps()], [true, true, 255, 1]);
  await js(`document.querySelector('.edit-head [aria-label^="Đóng"]').click()`);
  await see(`store.get().view.chosen.join() === '${own}'`, 'it is chosen on the canvas once the window is closed');
});

act('a second press does not take the part out twice, and what goes wrong is said in the window', async () => {
  await start();
  const before = await versions();
  await js(`{ const [, , out] = document.querySelectorAll('.area-row button'); out.click(); out.click(); }`);
  await see(`document.querySelector('.edit-told').textContent.startsWith('Đã tách')`, 'it is done');
  await page.sleep(300);
  assert.equal((await versions()).length, before.length + 1);
  await js(`store.addTouchedUp = async () => { throw new Error('Hết chỗ trên đĩa.'); }`);
  await press('Tách thành ảnh riêng', '.edit');
  await see(`document.querySelector('.edit-told').textContent.includes('Hết chỗ trên đĩa')`, 'the reason');
  await press('Tách thành ảnh riêng', '.edit');
});

act('where there is nothing to see nothing is made, and the window says so', async () => {
  await open();
  await key('l');
  await around([0.05, 0.1], 0.03);
  for (const [label, words] of [['Đổi sang màu này', 'đổi màu'], ['Xoá phần trong vùng', 'xoá'], ['Tách thành ảnh riêng', 'tách']]) {
    await press(label!, '.edit');
    await frames();
    assert.equal(await told(), `Trong vùng không có gì để ${words}.`);
  }
  assert.deepEqual([await steps(), (await versions()).length], [1, 2]);
});

act('command A chooses all, with Shift command I the rest, command D lets go; Escape too, and only then closes the window', async () => {
  await open();
  await key('d', COMMAND);
  await key('a', COMMAND);
  assert.deepEqual(await chosen(BLUE, RED, HEM), [true, true, true]);
  await key('d', COMMAND);
  assert.equal(await hasArea(), false);
  await key('w');
  await click(BLUE);
  await key('i', COMMAND, 'shift');
  assert.deepEqual(await chosen(BLUE, RED, HEM), [false, true, true]);
  await key('Escape');
  assert.deepEqual([await hasArea(), await isOpen(), await steps()], [false, true, 5]);
  await key('Escape');
  assert.equal(await isOpen(), false);
});

act('larger, smaller, softer and turned over, each is a step', async () => {
  await start();
  /** Where the edge of the area is drawn in the middle of the cloth, in px from the left side of the picture. The cloth begins at 40. */
  const left = async () => js<number>(`(() => { const over = document.querySelector('.edit-edge');
    const [o, r] = [over, document.querySelector('.edit-sheet')].map((one) => one.getBoundingClientRect());
    const line = over.getContext('2d').getImageData(0, Math.round(r.y + r.height * 0.3 - o.y), over.width, 1).data;
    return (line.findIndex((share, i) => i % 4 === 3 && share > 200) / 4 + o.x - r.x) / r.width * 400; })()`);
  const at = await left();
  await press('Nở vùng', '.edit');
  await press('Nở vùng', '.edit');
  await frames();
  assert.ok(Math.abs(at - await left() - 2) < 0.8, `${at} went to ${await left()}`);
  for (let n = 0; n < 4; n++) await press('Co vùng', '.edit');
  await frames();
  assert.ok(Math.abs(await left() - at - 2) < 0.8, `${at} went to ${await left()}`);
  await press('Mềm viền', '.edit');
  await press('Đảo vùng', '.edit');
  await frames();
  assert.deepEqual(await chosen(BLUE, RED, [41 / 400, 0.3]), [false, true, true], 'the rim that was given up belongs to the rest');
  assert.equal(await steps(), 1 + 2 + 4 + 2);
});

act('a part too small to shrink is gone, and the bar says again what to do', async () => {
  await open();
  await key('l');
  await around(RED, 0.001);
  assert.equal(await hasArea(), false, 'a hand that trembled has only set a point');
  await key('Escape');
  await around(RED, 0.02);
  for (let n = 0; n < 12 && await hasArea(); n++) await press('Co vùng', '.edit');
  await frames();
  assert.deepEqual([await hasArea(), await told()], [false, 'Trong vùng không còn gì nên đã bỏ chọn.']);
  assert.match(await bar(), /^Khoanh vùng Kéo một vòng, hoặc bấm từng điểm\. Shift thêm vùng, (Option|Alt) bớt vùng\.$/);
  assert.equal(await inWindow(), true, 'the keyboard was on the button that is gone');
});

act('with the keyboard alone: Tab goes to the row, and when it is gone the next key is still heard', async () => {
  await start();
  const labels = [];
  for (let n = 0; n < 5; n++) { await page.key('Tab'); labels.push(await js(`document.activeElement.innerText.trim()`)); }
  assert.deepEqual(labels, ['Đổi sang màu này', 'Xoá phần trong vùng', 'Tách thành ảnh riêng', 'Nhờ AI vẽ lại vùng này', 'Bỏ chọn']);
  await key('Enter');
  assert.deepEqual([await hasArea(), await inWindow()], [false, true]);
  await key('z', COMMAND);
  assert.equal(await hasArea(), true);
});

act('in a narrow window every button of the row can be pressed', async () => {
  await start([560, 800]);
  const free = await js<boolean[]>(`[...document.querySelectorAll('.area-row button')].map((one) => { const r = one.getBoundingClientRect();
    return document.elementFromPoint(r.x + 2, r.y + r.height / 2) === one && document.elementFromPoint(r.right - 2, r.y + r.height / 2) === one; })`);
  assert.deepEqual(free, Array(5).fill(true));
  await click(NOTHING);
  assert.equal(await hasArea(), true);
});

act('whoever came to outline a part finds the button for it first, and in the colour of the main one', async () => {
  const row = () => js<[string, boolean][]>(`[...document.querySelectorAll('.area-row button')].map((one) => [one.innerText.trim(), one.classList.contains('main')])`);
  await start();
  const [first, ...others] = await row();
  assert.deepEqual([first, others.some(([label, isMain]) => label === 'Nhờ AI vẽ lại vùng này' && !isMain)], [['Đổi sang màu này', false], true]);
  await open('area');
  await page.key('a', { mods: 'meta' });
  await frames();
  assert.deepEqual((await row())[0], ['Nhờ AI vẽ lại vùng này', true]);
});
