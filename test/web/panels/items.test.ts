/** The list of items on the left: what a row says, finding, sorting out, going to pictures, the order. What hands and keys do there. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item, Variant } from '../../../src/shared/types.ts';
import { faceOf, wordOf } from '../../../src/web/panels/itemrow.ts';
import { act, held, ids, items, js, middle, page, press, rect, retype, row, see, words } from './itemspage.ts';

const picture = (id: string, state: Variant['state'], slot: number | null = null) => ({ id, state, slot }) as Variant;

test('how far an item is, in one word', () => {
  const say = (variants: Variant[], more: Partial<Parameters<typeof wordOf>[1]>) =>
    wordOf({ variants }, { picked: 0, wanted: 1, waiting: 0, failed: null, done: false, ...more })[0];
  const [one, gone] = [picture('a', 'new'), picture('b', 'rejected')];
  assert.deepEqual([say([], {}), say([gone], {}), say([one], {})], ['Chưa có ảnh', 'Chưa có ảnh', 'Chưa chốt']);
  assert.deepEqual([say([one], { waiting: 2 }), say([one], { failed: 'Hết lượt' })], ['Chờ ảnh', 'Lỗi']);
  assert.equal(say([one], { picked: 1, wanted: 2, waiting: 1 }), 'Đã chốt 1/2');
  assert.equal(say([one], { picked: 2, done: true, failed: 'Hết lượt' }), 'Đã chốt');
});

test('the picture of a row is the settled one, else the first that was not turned down', () => {
  const face = (...variants: Variant[]) => faceOf({ variants } as Item)?.id;
  assert.equal(face(picture('a', 'rejected'), picture('b', 'new'), picture('c', 'picked', 2), picture('d', 'picked', 1)), 'd');
  assert.equal(face(picture('a', 'rejected'), picture('b', 'new')), 'b');
  assert.equal(face(picture('a', 'rejected')), undefined);
});

act('every row says what it is and how far it is', async () => {
  assert.deepEqual(await words('.left-tabs [role="tab"]'), ['Món 18', 'Board']);
  assert.deepEqual(await words('.chip'), ['Tất cả 18', 'Chưa chốt đủ 11', 'Chờ ảnh 2', 'Cần xem lại 1']);
  const all = await words('.item-row');
  assert.deepEqual([0, 1, 4, 12, 17].map((n) => all[n]), [
    'Gấu bông 501 · nâu, đeo nơ xanh, ngồi Chưa chốt', 'Lọ thuỷ tinh 502 · trong, hơi xanh Đã chốt', 'Khăn len 505 · kem, có tua Đã chốt 1/2',
    'Đồng hồ quả quýt 513 · đồng, dây xích Chờ ảnh', 'Lồng đèn 518 · giấy đỏ Chưa có ảnh',
  ]);
  await js('agent({ fail: 9, pause: 0 })');
  await see(`document.querySelector('${row('i12')} .item-word').innerText === 'Lỗi'`, 'the failure');
  assert.equal(await js(`document.querySelector('${row('i12')} .item-go').title`), 'Lỗi: Hết lượt tạo ảnh, thử lại sau 13:00');
  assert.deepEqual((await words('.chip'))[2], 'Chờ ảnh 2');
});

act('the search does not mind accents, Escape empties it and then leaves it', async () => {
  await page.click('#items-find');
  await page.type('do hop');
  await see(`!document.querySelector('.item-none').hidden`, 'nothing found');
  assert.deepEqual(await words('.item-none'), ['Không có món nào khớp.']);
  await retype('chum chia');
  await see(`document.querySelector('.item-none').hidden`, 'one item');
  assert.deepEqual((await words('.item-row .cut')).slice(0, 1), ['Chùm chìa khoá']);
  await page.key('Enter');
  assert.deepEqual([await js('store.get().view.chosen'), await held()], [['v9x0'], 'items-find'], 'Enter goes to what was found and the search goes on');
  await page.key('Escape');
  assert.deepEqual([await js(`document.querySelector('#items-find').value`), await js('store.get().view.search'), await held()], ['', '', 'items-find']);
  assert.equal((await words('.item-row')).length, 18);
  await page.key('Escape');
  assert.equal(await held(), 'canvas');
  await page.click('#items-find');
  await page.type('cán gỗ');
  await page.key('ArrowDown');
  assert.equal(await held(), 'i3', 'the arrow goes to the first one that was found');
});

act('the chips sort the list, and it says when nothing is left', async () => {
  await press('Cần xem lại 1');
  assert.deepEqual(await ids(), ['i10']);
  assert.deepEqual(await js(`[...document.querySelectorAll('.items-card .chip')].map((one) => one.getAttribute('aria-pressed'))`), ['false', 'false', 'false', 'true']);
  await js(`store.toggleReject(['v10x1'])`);
  await see(`!document.querySelector('.item-none').hidden`, 'nothing to look at any more');
  await press('Tất cả 18');
  assert.equal((await words('.item-row')).length, 18);
});

act('the mark on a picture that may be cut wrong goes when somebody decides about it, and is back when it is free again', async () => {
  const says = () => js<boolean[]>(`((el) => [el.querySelector('.tile-doubt') !== null, el.ariaLabel.includes('cắt chưa chắc')])(document.querySelector('.tile[data-id="v10x1"]'))`);
  const now = async (isThere: boolean, what: string) => { await see(`(document.querySelector('.tile[data-id="v10x1"] .tile-doubt') !== null) === ${isThere}`, what); assert.deepEqual(await says(), [isThere, isThere], what); };
  await now(true, 'nobody has looked yet');
  await js(`store.togglePick(['v10x1'])`);
  await now(false, 'settled');
  await js(`store.togglePick(['v10x1'])`);
  await now(true, 'free again');
  await js(`store.setView({ rejected: true }); store.toggleReject(['v10x1'])`);
  await now(false, 'turned down');
});

act('a click goes to the pictures of an item and gives them the keyboard', async () => {
  await page.click(row('i3'));
  assert.deepEqual([await js('store.get().view.chosen'), await held()], [['v3x0', 'v3x1'], 'canvas']);
  assert.deepEqual(await ids('.item-row.on'), ['i3']);
  await js(`window.many = []; desk.prompt.many = (ids) => many.push(ids)`);
  await page.click(row('i14'));
  assert.deepEqual([await js('many'), await js('store.get().view.chosen')], [[['i14']], ['v3x0', 'v3x1']], 'without a picture the box for the first ones opens');
  await page.click(row('i12'));
  assert.deepEqual([await js('many.length'), (await js<string[]>('store.get().view.chosen')).length], [1, 2], 'pictures to come can be looked at');
});

act('a picture chosen elsewhere marks its row and brings it into sight', async () => {
  const [top, bottom] = await rect<[number, number]>('.item-scroll', '[r.top, r.bottom]');
  const inSight = (id: string) => rect<boolean>(row(id), `r.top >= ${top} && r.bottom <= ${bottom}`);
  assert.equal(await inSight('i250'), false);
  await js(`store.setView({ chosen: ['v250x0'] })`);
  await see(`document.querySelector('${row('i250')}').matches('.on')`, 'the mark');
  assert.equal(await inSight('i250'), true);
  assert.deepEqual(await ids('.item-row.on'), ['i250']);
  const scrolled = () => js<number>(`document.querySelector('.item-scroll').scrollTop`);
  const at = await scrolled();
  // The first row, half of which is out of sight.
  await page.click(100, top + 6);
  assert.notDeepEqual(await js('store.get().view.chosen'), ['v250x0']);
  assert.equal(await scrolled(), at, 'the list stays where it is after a click in it');
}, { query: '?items=300' });

act('the list keeps still under a picture that is held, and goes to its row once it is let go', async () => {
  const scrolled = () => js<number>(`document.querySelector('.item-scroll').scrollTop`);
  const [x, y] = await middle('.item-scroll');
  await page.wheel(x, y, 0, 3000);
  await see(`document.querySelector('.item-scroll').scrollTop > 2000`, 'the way down');
  const at = await scrolled();
  const [px, py] = await js<[number, number]>(`(() => { const r = document.querySelector('.tile').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const mouse = (type: string, buttons: number) => page.send('Input.dispatchMouseEvent', { type, x: px, y: py, button: 'left', buttons, clickCount: 1 });
  await mouse('mousePressed', 1);
  await see('store.get().view.chosen.length === 1', 'the choice');
  await page.sleep(100);
  assert.equal(await scrolled(), at);
  await mouse('mouseReleased', 0);
  await see(`document.querySelector('.item-scroll').scrollTop < 100`, 'the way to its row');
}, { query: '?items=300' });

act('the list is where it was when the card comes back', async () => {
  const [x, y] = await middle('.item-scroll');
  await page.wheel(x, y, 0, 900);
  await see(`document.querySelector('.item-scroll').scrollTop > 800`, 'the way down');
  const at = await js(`document.querySelector('.item-scroll').scrollTop`);
  await js(`store.setView({ left: null })`);
  await js(`store.setView({ left: 'boards' })`);
  await js(`store.setView({ left: 'items' })`);
  assert.equal(await js(`document.querySelector('.item-scroll').scrollTop`), at);
}, { query: '?items=300' });

act('a row is dragged to another place', async () => {
  const order = () => items('id');
  const [x, y] = await middle(row('i1'));
  const [, low] = await middle(row('i4'));
  await page.drag(x, y, x + 6, low + 14);
  assert.deepEqual((await order()).slice(0, 6), ['i0', 'i2', 'i3', 'i4', 'i1', 'i5']);
  assert.deepEqual(await js('store.get().view.chosen'), [], 'the end of a drag is no click');
  assert.deepEqual((await ids()).slice(0, 6), ['i0', 'i2', 'i3', 'i4', 'i1', 'i5']);
  // Back by its grip, with a look at the line on the way.
  const [, from] = await middle(row('i1'));
  await page.move(x, from);
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 23, y: from, button: 'left', buttons: 1, clickCount: 1 });
  await page.move(40, from - 60, { buttons: 1 });
  const [, high] = await middle(row('i2'));
  await page.move(40, high - 15, { buttons: 1 });
  const line = () => rect<number | null>('.item-line', 'r.height ? Math.round(r.top + 1) : null');
  assert.equal(await line(), Math.round(high - 21));
  assert.deepEqual(await words('.item-carried'), ['Lọ thuỷ tinh']);
  await page.key('Escape');
  assert.deepEqual([await line(), await words('.item-carried')], [null, []], 'Escape lets go of it');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 40, y: high - 15, button: 'left', clickCount: 1 });
  assert.deepEqual((await order()).slice(0, 6), ['i0', 'i2', 'i3', 'i4', 'i1', 'i5']);
  assert.equal(await js(`!document.querySelector('.items-card').hidden`), true, 'the card stays');
});

act('the list goes along while a row is held near its end', async () => {
  const [x, y] = await middle(row('i0'));
  const bottom = await rect<number>('.item-scroll', 'r.bottom');
  await page.move(x, y);
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await page.move(x, y + 30, { buttons: 1 });
  await page.move(x, bottom - 4, { buttons: 1 });
  await see(`(({ scrollTop, clientHeight, scrollHeight }) => scrollTop + clientHeight >= scrollHeight - 1)(document.querySelector('.item-scroll'))`, 'the end of the list');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y: bottom - 4, button: 'left', clickCount: 1 });
  assert.deepEqual((await items('id')).slice(-2), ['i17', 'i0']);
});

act('while rows are hidden the order stays, and the grip says why', async () => {
  const grip = '.item-row:not([hidden]) .item-grip';
  const hint = async (text: string) => {
    await page.move(...await middle(grip));
    await see(`document.querySelector('${grip}').title.includes('${text}')`, text);
  };
  await hint('Kéo để đổi chỗ, hoặc');
  await press('Chưa chốt đủ 11');
  await hint('Bỏ tìm và lọc rồi mới đổi chỗ được.');
  const before = await items('id');
  const [x, y] = await middle('.item-row:not([hidden])');
  await page.drag(x, y, x, y + 100);
  assert.deepEqual(await js('store.get().notices.map(({ text }) => text)'), ['Bỏ tìm và lọc rồi mới đổi chỗ được.']);
  await page.drag(x, y, x, y + 8);
  assert.deepEqual(await js('[store.get().view.chosen, desk.prompt.isOpen()]'), [[], false], 'let go on the same row it is no click');
  await page.click(x, y);
  assert.notDeepEqual(await js('store.get().view.chosen'), [], 'the next click counts again');
  await js(`store.setView({ chosen: [] }); for (const { id } of store.get().notices) store.dismiss(id)`);
  await js(`document.querySelector('.item-row:not([hidden]) .item-go').focus()`);
  await page.key('ArrowDown', { mods: 'alt' });
  assert.deepEqual(await items('id'), before);
  assert.equal(await js('store.get().notices.at(-1).text'), 'Bỏ tìm và lọc rồi mới đổi chỗ được.');
});

act('the list is one stop of the Tab key, arrows go through it', async () => {
  assert.equal(await js(`document.querySelectorAll('.item-list [tabindex="0"]').length`), 1);
  await page.click('#items-find');
  await page.key('ArrowDown');
  assert.equal(await held(), 'i0');
  const way = [['ArrowDown', 'i1'], ['ArrowDown', 'i2'], ['ArrowUp', 'i1'], ['End', 'i17'], ['ArrowDown', 'i17'], ['Home', 'i0'], ['ArrowUp', 'i0'], ['ArrowDown', 'i1']];
  for (const [key, to] of way) {
    await page.key(key);
    assert.equal(await held(), to, key);
  }
  await page.key('Tab', { mods: 'shift' });
  assert.equal(await held(), 'chip');
  await page.key('Tab');
  assert.equal(await held(), 'i1', 'it stops where it was');
  await page.key('Enter');
  assert.deepEqual([await js('store.get().view.chosen'), await held()], [['v1x0', 'v1x1'], 'i1'], 'the keyboard stays');
  await page.key('ArrowDown', { mods: 'alt' });
  await page.key('ArrowDown', { mods: 'alt' });
  assert.deepEqual([(await items('id')).slice(0, 5), await held()], [['i0', 'i2', 'i3', 'i1', 'i4'], 'i1']);
  await page.key('ArrowUp', { mods: 'alt' });
  assert.deepEqual([(await items('id')).slice(0, 5), await held()], [['i0', 'i2', 'i1', 'i3', 'i4'], 'i1'], 'also when its element is put elsewhere');
  await page.key('Delete');
  assert.deepEqual([(await items('id')).slice(0, 3), await held()], [['i0', 'i2', 'i3'], 'i3'], 'the next one takes its place');
  assert.match(String(await js('store.get().notices.at(-1).text')), /^Đã xoá “Lọ thuỷ tinh”/);
  await js('store.undo()');
  assert.deepEqual([(await items('id')).slice(0, 3), await held()], [['i0', 'i2', 'i1'], 'i3']);
  await page.key('Escape');
  assert.deepEqual([await js('store.get().view.left'), await held()], [null, 'canvas']);
});

act('Backspace on a row takes nothing away, neither the item nor its chosen pictures, Delete does', async () => {
  const there = () => js(`[store.get().open.items.length, store.get().open.items[1].variants.map(({ state }) => state), store.get().notices.length]`);
  await page.click('#items-find');
  await page.key('ArrowDown');
  await page.key('ArrowDown');
  await page.key('Backspace');
  assert.deepEqual([await held(), await there()], ['i1', [18, ['picked', 'new'], 0]]);
  await page.key('Enter');
  assert.deepEqual(await js('store.get().view.chosen'), ['v1x0', 'v1x1']);
  await page.key('Backspace');
  // On the canvas it waits a moment, see canvas/keys.ts.
  await page.sleep(100);
  assert.deepEqual([await held(), await there()], ['i1', [18, ['picked', 'new'], 0]], 'nor when its pictures are chosen');
  await page.key('Delete');
  assert.deepEqual([(await items('id')).slice(0, 2), await held()], [['i0', 'i2'], 'i2']);
});

act('a row that leaves the filter hands the keyboard to the next one', async () => {
  await press('Chưa chốt đủ 11');
  await page.key('Tab');
  await page.key('Tab');
  await page.key('Tab');
  assert.equal(await held(), 'i0');
  await page.key('ArrowDown');
  await js(`store.togglePick(['v3x0'])`);
  await see(`document.querySelector('${row('i3')}').hidden`, 'the row goes');
  assert.equal(await held(), 'i4');
});
