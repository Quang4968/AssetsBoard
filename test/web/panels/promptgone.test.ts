/** Somebody else removes what the box is about, while hands are on the keys. */
import assert from 'node:assert/strict';
import { act, asked, begin, choose, elsewhere, isOpen, isWriting, js, last, page, press, removedElsewhere, requests, see, text, type } from './promptpage.ts';

const GONE = 'Ảnh này không còn trên board. Chọn ảnh khác rồi vẽ lại.';
const LOST = 'Chỗ đang gõ vừa bị bỏ ở cửa sổ khác nên các chữ gõ tiếp không được ghi.';
const items = () => js<number>('store.get().open.items.length');
const told = () => js<string[]>('store.get().notices.map(({ text }) => text)');
/** With the keyboard on the canvas, R opens the box about this picture. */
const again = async (id: string) => { await choose(id); await js('desk.canvas.focus()'); await page.key('r'); assert.equal(await isWriting(), true); };
/** Clears the box the way a person does, and puts it away. */
const empty = async () => { await js(`document.querySelector('#prompt-text').select()`); await page.key('Backspace'); await page.key('Escape'); };
const turnedDownElsewhere = (id: string) => elsewhere(
  `const one = items.get('${id}'); items.set('${id}', { ...one, variants: one.variants.map((v) => ({ ...v, state: 'rejected', slot: null })) })`,
  'store.get().view.chosen.length === 0');

act('before the first letter: the box folds, the letters do nothing, and that is told once', async () => {
  for (const [id, go] of [['i3', removedElsewhere], ['i5', turnedDownElsewhere]] as const) {
    await again(id.replace('i', 'v') + 'x0');
    await go(id);
    await see('!desk.prompt.isOpen()', 'it folds');
    const before = await js('JSON.stringify([store.get().open, store.get().view])');
    await type('kaxpn');
    // As Unikey writes over what was typed, and as an input method takes a key for itself.
    await page.key('Backspace');
    await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Process', code: 'KeyA', windowsVirtualKeyCode: 229 });
    await page.key('a');
    await page.sleep(80);
    assert.deepEqual([await js('JSON.stringify([store.get().open, store.get().view])') === before, await isOpen(), await told()], [true, false, [LOST]]);
    await js('for (const { id } of store.get().notices) store.dismiss(id)');
    // Whoever stops and begins again means the canvas.
    await page.sleep(1250);
    await page.key('p');
    assert.deepEqual([await js('store.get().view.left'), await told()], ['items', []]);
    await page.key('p');
  }
});

act('in the middle of the words: they make no new item, and wait for another picture', async () => {
  const before = [await items(), await requests()];
  for (const [id, go] of [['i3', removedElsewhere], ['i5', turnedDownElsewhere]] as const) {
    await again(id.replace('i', 'v') + 'x0');
    await type('to hon');
    await go(id);
    await type(' nua');
    await page.key('Enter');
    await page.sleep(150);
    assert.deepEqual([await isOpen(), await isWriting(), await text(), (await last())[0]], [true, true, 'to hon nua', GONE]);
    assert.deepEqual([await items(), await requests()], [before[0]! - 1, before[1]], id);
    if (id === 'i3') await empty();
  }
  await choose('v2x0');
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu']);
  await page.key('Enter');
  await see('copied.length === 1', 'the request');
  assert.deepEqual((await asked()).map(({ from, wish }) => [from, wish]), [['v2x0', 'to hon nua'], ['v2x0', 'to hon nua']]);
});

act('one of three that go into one: the other two still do', async () => {
  await choose('v3x0', 'v5x0', 'v2x0');
  await begin();
  await type('to hon');
  await press('Gộp thành một');
  await removedElsewhere('i3');
  assert.deepEqual([await isOpen(), await last()], [true, ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu']]);
  await page.key('Enter');
  await see('copied.length === 1', 'the request');
  assert.deepEqual((await asked()).map(({ from, also }) => [from, also]), [['v5x0', ['v2x0']], ['v5x0', ['v2x0']]]);
});

act('after the words were sent: letters are letters still', async () => {
  await choose('v3x0', 'v5x0');
  await begin();
  await type('to hon');
  await page.key('Enter');
  await see('copied.length === 1', 'the request');
  const places = () => js('JSON.stringify(store.get().open.layout.places)');
  const before = await places();
  for (const [id, key] of [['i3', 'x'], ['i5', 'a']] as const) {
    await removedElsewhere(id);
    await page.key(key);
  }
  assert.deepEqual([await text(), await places() === before, (await last())[0]], ['to honxa', true, GONE]);
});

act('whoever empties the box, folds it, had it folded, or lets go of the picture begins a new item', async () => {
  for (const [way, id] of [['empty', 'i3'], ['fold', 'i5'], ['let go', 'i2'], ['folded', 'i6']] as const) {
    if (way === 'folded') await choose('v6x0'); else { await again(id.replace('i', 'v') + 'x0'); await type('to'); }
    if (way === 'let go') await choose(); else await removedElsewhere(id);
    if (way === 'empty') { await page.key('Backspace'); await page.key('Backspace'); await type('o'); }
    if (way === 'fold') { await page.key('Escape'); await begin(); }
    if (way === 'folded') { await begin(); await type('o'); }
    await see(`document.querySelector('.prompt-sum').textContent === '2 ảnh, khoảng 2 phút'`, way);
    await empty();
  }
});

act('put away by the person the next key works at once, also when the line was copied the old way', async () => {
  await again('v3x0');
  await page.key('a');
  await page.key('Escape');
  await page.key('p');
  assert.deepEqual([await js('store.get().view.left'), await told()], ['items', []]);
  await page.key('p');
  // As in a frame that may not use the clipboard.
  await js(`navigator.clipboard.writeText = () => Promise.reject(new Error('no leave')); document.execCommand = () => true; desk.prompt.open('gấu trúc bông'); store.setView({ chosen: [] })`);
  await page.key('Enter');
  await see(`!desk.prompt.isOpen() && store.get().notices.length`, 'the request');
  await page.key('p');
  assert.deepEqual([await js('store.get().view.left'), (await told()).includes(LOST)], ['items', false]);
});

act('a frame that waits does not take the words for a new item once its picture is there', async () => {
  const id = await js<string>(`document.querySelector('.tile.waiting').dataset.id`);
  await choose(id);
  await begin();
  assert.equal(await isOpen(), true);
  await page.type('đèn lồng giấy');
  await js('agent({ pause: 10 })');
  await see(`!document.querySelector('.tile.waiting')`, 'its picture');
  const before = await items();
  await press('Chép yêu cầu');
  await see('copied.length === 1', 'the request');
  assert.deepEqual([await items(), (await asked()).map(({ from }) => from)], [before + 1, [null, null]]);
});
