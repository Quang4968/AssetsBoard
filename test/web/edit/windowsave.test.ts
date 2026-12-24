/** Saving what was touched up: beside the picture, in its place when it was settled on, once however often it is pressed, and never lost when it fails. */
import assert from 'node:assert/strict';
import {
  act, chosen, closed, COMMAND, drawn, edit, isOpen, js, keyboard, page, press, said, see, solid, solidOf, start, stroke, sum, versions, words, wrong,
} from './windowpage.ts';

const save = `[...document.querySelectorAll('.edit-foot .btn')].at(-1)`;
/** Every picture that is sent waits until `letThrough`, or is refused with these words. */
const holdFiles = () => js(`{ window.sent = 0; const wait = new Promise((done) => { window.letThrough = done; }); disk.before = (call) => { if (call.startsWith('putPicture')) { sent++; return wait; } }; }`);
const refuseFiles = (why: string) => js(`disk.before = (call) => { if (call.startsWith('putPicture')) throw new Error('${why}'); }`);
const letAll = () => js(`disk.before = () => undefined`);

act('a saved picture lies beside the one it was made from, exactly as it was painted, and is chosen on the canvas', async () => {
  await start('v0x0');
  assert.deepEqual([await js(`${save}.disabled`), await words('.edit-becomes')], [true, ['Ảnh gốc giữ nguyên']], 'nothing to save yet');
  await stroke();
  const painted = await solid();
  await press('Lưu thành bản mới', '.edit-foot');
  await closed();
  const [first, , made] = await versions(0);
  assert.deepEqual([first, made!.slice(1)], [['v0x0', 'new', null, null], ['new', null, 'v0x0']]);
  assert.deepEqual([await chosen(), await keyboard()], [[made![0]], 'canvas']);
  assert.equal(await said(), 'Đã lưu thành bản 3 của “Gấu bông”. Ảnh gốc giữ nguyên.');
  assert.equal(await solidOf(made![0]), painted);
  assert.ok(await js(`(() => { const [old, made] = ['v0x0', '${made![0]}'].map((id) => document.querySelector('.tile[data-id="' + id + '"]').getBoundingClientRect());
    return made.left >= old.right || made.top >= old.bottom; })()`), 'nothing lies on the other');
});

act('the version of a settled picture takes its place. One undo on the canvas gives it back, and redo takes it again', async () => {
  await start('v1x0');
  assert.deepEqual(await words('.edit-becomes'), ['Lưu xong, bản mới được chốt thay bản này']);
  const before = await versions(1);
  assert.deepEqual(before[0], ['v1x0', 'picked', 1, null]);
  await stroke();
  await page.key('s', COMMAND);
  await closed();
  const after = await versions(1);
  assert.deepEqual([after[0], after[2]!.slice(1), after.length], [['v1x0', 'new', null, null], ['picked', 1, 'v1x0'], 3]);
  assert.equal(await said(), 'Đã lưu thành bản 3 của “Lọ thuỷ tinh”. Bản này được chốt thay ảnh gốc.');
  await page.key('z', COMMAND);
  assert.deepEqual(await versions(1), before);
  await page.key('z', { mods: [COMMAND.mods, 'shift'] });
  assert.deepEqual(await versions(1), after);
});

act('pressed twice it is saved once, and as long as it lasts nothing in the window can be used', async () => {
  await start('v0x0');
  const [, painted] = await stroke();
  await holdFiles();
  const [x, y] = await js<[number, number]>(`(() => { const r = ${save}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await page.click(x, y, { count: 2 });
  await see('sent === 1', 'the picture is on its way');
  assert.equal(await js(`${save}.textContent`), 'Đang lưu');
  await page.click(x, y);
  for (const name of ['s', 'z']) await page.key(name, COMMAND);
  for (const name of ['e', 'Escape', 'Delete']) await page.key(name);
  await press('Đóng (Esc)', '.edit').then(() => page.sleep(50));
  assert.deepEqual([await isOpen(), await js(`document.querySelector('.edit-rail [aria-pressed="true"]').dataset.tool`), await sum() === painted], [true, 'brush', true]);
  await js('letThrough()');
  await closed();
  await page.sleep(100);
  assert.deepEqual([(await versions(0)).length, await js('sent')], [3, 2], 'the picture and its small one');
});

act('what goes wrong stays readable, everything is there still, and the next try works', async () => {
  await start('v0x0');
  const [before, painted] = await stroke();
  await refuseFiles('Ổ đĩa đã đầy.');
  await page.key('s', COMMAND);
  await see(`!document.querySelector('.edit-line.wrong').hidden`, 'it says so');
  const text = 'Chưa lưu được. Ổ đĩa đã đầy. Phần vừa sửa vẫn còn ở đây.';
  assert.deepEqual([await wrong(), await isOpen(), await keyboard(), await js(`${save}.disabled`), (await versions(0)).length], [[text, null], true, 'table', false, 2]);
  await page.sleep(5300);
  assert.deepEqual(await wrong(), [text, null], 'longer than what is only told');
  await page.key('z', COMMAND);
  await drawn();
  assert.equal(await sum(), before);
  await page.key('z', { mods: [COMMAND.mods, 'shift'] });
  await drawn();
  assert.equal(await sum(), painted);
  await letAll();
  await press('Lưu thành bản mới', '.edit-foot');
  await closed();
  assert.equal((await versions(0)).length, 3);
});

act('when another window took the picture off the board, the work can still be saved as a new item', async () => {
  await start('v0x0');
  await stroke();
  const painted = await solid();
  await js(`{ const other = disk.api(); await other.loadBoard('do-choi'); await other.deleteItems('do-choi', ['i0']); disk.tell(); }`);
  await see(`document.querySelector('.edit-becomes').textContent === 'Ảnh này không còn trên board'`, 'the foot says that it is gone');
  await page.key('s', COMMAND);
  await see(`!document.querySelector('.edit-line.wrong').hidden`, 'it says so');
  assert.deepEqual(await wrong(), ['Chưa lưu được. Ảnh này không còn trên board nên không làm tiếp được. Phần vừa sửa vẫn còn ở đây.', 'Lưu thành món mới']);
  const items = () => js<[string, number][]>(`store.get().open.items.map(({ name, variants }) => [name, variants.length])`);
  assert.equal((await items()).some(([name]) => name === 'Gấu bông'), false);
  await press('Lưu thành món mới', '.edit');
  await closed();
  const [id] = await chosen();
  assert.deepEqual((await items()).filter(([name]) => name === 'Gấu bông'), [['Gấu bông', 1]]);
  assert.equal(await solidOf(id!), painted);
  await page.key('z', COMMAND);
  assert.equal((await items()).some(([name]) => name === 'Gấu bông'), false, 'one step back on the canvas');
});

act('when another window took back only the version, the work goes to the item it belongs to', async () => {
  await start('v0x1');
  await stroke();
  const painted = await solid();
  await js(`{ const other = disk.api(); const [first] = (await other.loadBoard('do-choi')).items; await other.saveItems('do-choi', [{ ...first, variants: first.variants.slice(0, 1) }]); disk.tell(); }`);
  await see(`document.querySelector('.edit-becomes').textContent === 'Ảnh này không còn trên board'`, 'the foot says that it is gone');
  await page.key('s', COMMAND);
  await see(`!document.querySelector('.edit-line.wrong').hidden`, 'it says so');
  assert.equal((await wrong())![1], 'Lưu vào “Gấu bông”');
  const count = await js('store.get().open.items.length');
  await press('Lưu vào “Gấu bông”', '.edit');
  await closed();
  const [id] = await chosen();
  assert.deepEqual([await js('store.get().open.items.length'), (await versions(0)).map(([one]) => one)], [count, ['v0x0', id]], 'no second item of that name');
  assert.equal(await solidOf(id!), painted);
});

act('when the whole board is gone, the work can still be saved as a file', async () => {
  await start('v0x0');
  await stroke();
  await js(`{ const other = disk.api(); await other.deleteBoard('do-choi'); disk.tell(); }`);
  await see('store.get().open === null', 'the board is gone');
  await page.key('s', COMMAND);
  await see(`!document.querySelector('.edit-line.wrong').hidden`, 'it says so');
  const [text, button] = (await wrong())!;
  assert.deepEqual([text, button], ['Chưa lưu được. Board này không còn mở được, có thể vừa bị xoá ở nơi khác. Phần vừa sửa vẫn còn ở đây.', 'Lưu thành file PNG']);
  await press('Lưu thành file PNG', '.edit');
  await closed();
  assert.deepEqual(await js('[...disk.singles.keys()]'), ['asset-board/png/do-choi/gau-bong.png']);
  assert.match(await js('store.get().notices.at(-1).text'), /^Đã lưu gau-bong\.png/);
});

act('nothing was changed, so there is nothing to save: neither with the button nor with the keys', async () => {
  await start('v0x0');
  await stroke();
  await page.key('z', COMMAND);
  await drawn();
  await page.key('s', COMMAND);
  await page.sleep(80);
  assert.deepEqual([await isOpen(), await js(`${save}.disabled`), (await versions(0)).length], [true, true, 2]);
  await page.key('Escape');
  await closed();
  await edit('v0x0');
  assert.equal(await js(`${save}.disabled`), true);
});
