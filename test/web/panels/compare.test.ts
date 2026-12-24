/** The window that lays two pictures over each other: which ones, what it says of them, settling on one, and how it closes. */
import assert from 'node:assert/strict';
import { elsewhere } from './elsewhere.ts';
import { act, compare, isShown, js, open, page, plain, press, rect, says, see, seen } from './comparepage.ts';

const stateOf = (id: string) => js<string>(`store.get().open.items.flatMap(({ variants }) => variants).find((one) => one.id === '${id}').state`);
const isOpen = () => js<boolean>(`document.querySelector('.compare') !== null`);
const onCanvas = () => js<boolean>(`document.activeElement.matches('.canvas')`);
const told = () => js<string | null>(`document.querySelector('.compare-told:not([hidden])')?.textContent ?? null`);

act('V lays a picture over the one it was drawn from, the original on the left', async () => {
  await open();
  await plain({ v1x0: '#f00', v1x1: '#00f' });
  await compare('v1x1');
  assert.deepEqual(await says(), ['So ảnh: Lọ thuỷ tinh', 'Ảnh gốc, bản 1 · 500×760 | Bỏ chốt', 'Bản 2 · 500×760 | Chốt bản này']);
  await see(`[...document.querySelectorAll('.compare img')].every((one) => one.naturalWidth === 500)`, 'the whole files');
  assert.deepEqual(await seen([0.45, 0.5], [0.55, 0.5]), ['red', 'blue']);
});

act('of two versions the older one is on the left, however they were chosen', async () => {
  await open();
  await js('store.setView({ rejected: true })');
  for (const ids of [['v1x0', 'v1x1'], ['v1x1', 'v1x0']]) { await compare(...ids); assert.match((await says())[1]!, /^Ảnh gốc, bản 1/, ids.join()); }
  for (const ids of [['v10x1', 'v10x2'], ['v10x2', 'v10x1']]) {
    await compare(...ids);
    assert.deepEqual((await says()).slice(1), ['Bản 2 · 800×660 | Chốt bản này', 'Bản 3 · 800×660 · đã bỏ | Chốt bản này'], ids.join());
  }
  // Given away and back it has the higher number, and is the original all the same.
  await js(`store.movePictures(['v1x0'], 'i2'); store.movePictures(['v1x0'], 'i1')`);
  await compare('v1x1');
  assert.deepEqual((await says()).slice(1).map((text) => text.split(' ·')[0]), ['Ảnh gốc, bản 2', 'Bản 1']);
});

act('pictures of two items have the names of both, long ones are cut and the numbers stay', async () => {
  await open('', 560, 420);
  await compare('v5x0', 'v0x0');
  assert.deepEqual((await says()).map((text) => text.split(' |')[0]), ['So ảnh: Giày vải và Gấu bông', 'Giày vải, bản 1 · 800×680', 'Gấu bông, bản 1 · 620×800']);
  await js(`store.editItem('i5', { name: 'Đồng hồ quả quýt mạ vàng có dây xích và nắp khắc hoa văn' }); store.editItem('i0', { name: '', code: '' })`);
  await see(`document.querySelector('.compare h2').textContent.endsWith(' và Món chưa có tên')`, 'the new names');
  const [number, button] = [await rect('.compare-side p > .nowrap'), await rect('.compare-side .btn')];
  assert.ok(number.right <= button.x && number.width > 90, `the number ends at ${number.right}, the button begins at ${button.x}`);
});

act('in a narrow window two long names stand beside each other, each over its own picture', async () => {
  await open('', 480, 600);
  await js(`for (const id of ['i0', 'i5']) store.editItem(id, { name: 'Đồng hồ quả quýt mạ vàng có dây xích và nắp khắc hoa văn' })`);
  await compare('v5x0', 'v0x0');
  const [all, left, right] = [await rect('.compare-sides'), await rect('.compare-side > p'), await rect('.compare-side:last-child > p')];
  assert.ok(left.x >= all.x && left.right <= right.x && right.right <= all.right, `the left one ends at ${left.right}, the right one begins at ${right.x}`);
});

act('settling on one lets go of the other, and both buttons say so, also when another window did it', async () => {
  await open();
  await compare('v1x1');
  const buttons = async () => (await says()).slice(1).map((text) => text.split('| ')[1]);
  await press('Chốt bản này', '.compare');
  assert.deepEqual([await buttons(), await stateOf('v1x0'), await stateOf('v1x1'), await told()], [['Chốt bản này', 'Bỏ chốt'], 'new', 'picked', null]);
  await press('Bỏ chốt', '.compare');
  assert.deepEqual([await buttons(), await stateOf('v1x1')], [['Chốt bản này', 'Chốt bản này'], 'new']);
  await js('store.flush()');
  await elsewhere(`await api.saveItems('do-choi', [{ ...item('i1'), variants: item('i1').variants.map((one, n) => ({ ...one, state: n ? 'new' : 'picked', slot: n ? null : 1 })) }])`);
  await see(`document.querySelector('.compare-side button').textContent === 'Bỏ chốt'`, 'what the other window did');
  // An item that needs two keeps both.
  await js(`store.editItem('i1', { wanted: 2 })`);
  await press('Chốt bản này', '.compare');
  assert.deepEqual([await buttons(), await told()], [['Bỏ chốt', 'Bỏ chốt'], null]);
});

act('a version that is not in sight and gives way is named', async () => {
  await open();
  await js('store.setView({ rejected: true })');
  await compare('v10x1', 'v10x2');
  await press('Chốt bản này', '.compare');
  assert.deepEqual([await told(), await stateOf('v10x0'), await stateOf('v10x1')], ['Món này chỉ cần một ảnh nên bản 1 được bỏ chốt.', 'new', 'picked']);
});

act('Escape, the button and a press beside it close the window, a press in it does not, and the keyboard is on the canvas again', async () => {
  await open();
  const ways: [string, () => Promise<unknown>][] = [
    ['Escape', () => page.key('Escape')], ['the button', () => press('Đóng (Esc)', '.compare')], ['a press beside it', () => page.click(60, 450)],
  ];
  for (const [way, close] of ways) {
    await compare('v1x1');
    const { x, y, right, bottom } = await rect('.compare');
    for (const at of [[x + 6, bottom - 6], [right - 8, y + 90]] as const) await page.click(...at);
    assert.equal(await isOpen(), true);
    await close();
    await see(`!document.querySelector('.compare')`, way);
    assert.deepEqual([await onCanvas(), await js('store.get().view.chosen')], [true, ['v1x1']], way);
  }
});

act('when one of the two leaves the board in another window, this one closes and says why', async () => {
  await open();
  await compare('v1x1');
  await elsewhere(`await api.deleteItems('do-choi', ['i5'])`);
  assert.equal(await isOpen(), true, 'another picture is no matter');
  await elsewhere(`await api.deleteItems('do-choi', ['i1'])`);
  await see(`!document.querySelector('.compare')`, 'closed');
  assert.deepEqual([await js('store.get().notices.at(-1).text'), await onCanvas()], ['Một trong hai ảnh đang so không còn trên board.', true]);
  // Another board is open: that can be seen.
  await compare('v2x1');
  await js(`store.openBoard('phong-ngu')`);
  await see(`!document.querySelector('.compare')`, 'closed');
  assert.equal(await js('store.get().notices.length'), 1);
});

act('where the board may only be looked at two pictures can be compared all the same, only settling is off', async () => {
  await open('reading');
  await compare('v1x1');
  assert.deepEqual((await says()).slice(1).map((text) => text.split('| ')[1]), ['(Bỏ chốt)', '(Chốt bản này)']);
  const { x, y, width, height } = await rect('.compare-side:last-child button');
  await page.click(x + width / 2, y + height / 2);
  await page.key('End');
  assert.equal(await js(`document.querySelector('.compare-line').ariaValueNow`), '100', 'the keyboard is still on the line');
});

act('the small file does until the whole one is there, and a picture without a file says so', async () => {
  await open();
  await plain({ v1x0: '#f00', v1x1: '#00f' });
  await js(`disk.boards.get('do-choi').pictures.delete('images/v1x1.png')`);
  await compare('v1x1');
  await see(`[...document.querySelectorAll('.compare img')].map((one) => one.naturalWidth).join() === '500,50'`, 'one whole file, one small one');
  assert.deepEqual([await seen([0.55, 0.5]), await js(isShown('.compare-gone'))], [['blue'], false]);
  await js(`disk.boards.get('do-choi').pictures.delete('thumbs/v1x1.png')`);
  await compare('v1x1');
  await see(isShown('.newer .compare-gone'), 'words in its place');
  assert.match(await js(`document.querySelector('.newer .compare-gone').textContent`), /^Không mở được file v1x1\.png/);
  assert.equal(await js(isShown('.older .compare-gone')), false);
  // Chrome tells of files that are not there as well.
  page.errors.length = 0;
});

act('from a low window to a large one everything is in sight and the pictures have most of the room', async () => {
  await open();
  await compare('v1x1');
  for (const [width, height] of [[560, 420], [560, 800], [1180, 760], [1440, 900], [2560, 1440]] as const) {
    await page.size(width, height);
    await page.sleep(80);
    const [all, table, right, close] = [await rect('.compare'), await rect('.compare-table'), await rect('.compare-side:last-child'), await rect('.compare .icon-btn')];
    const at = `${width}x${height}: ${JSON.stringify([all, table, right])}`;
    assert.ok(all.x >= 12 && all.y >= 12 && all.right <= width - 12 && all.bottom <= height - 12, at);
    assert.ok([table, right, close].every((one) => one.x > all.x && one.right < all.right && one.y > all.y && one.bottom < all.bottom), at);
    assert.ok(right.bottom <= table.y && table.height >= height * 0.55 && table.width >= Math.min(820, width - 80), at);
    assert.equal(await js(`document.querySelector('.compare').scrollHeight > document.querySelector('.compare').clientHeight`), false, at);
  }
});
