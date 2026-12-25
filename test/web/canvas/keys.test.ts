/** What the keys of the page do, and when they do nothing. */
import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { isRetyped } from '../../../src/web/app/shortcuts.ts';
import { act, button, choose, chosen, click, COMMAND, js, open, page, picture, see, SHIFT, stateOf, view } from './commands.ts';

beforeEach(async () => { if (page) await open(); });
const isOpen = () => js<boolean>('desk.prompt.isOpen()');
const places = (...ids: string[]) => js<[number, number][]>(`${JSON.stringify(ids)}.map((id) => store.get().open.layout.places[id])`);
const awaited = () => js<string>(`document.querySelector('.tile.waiting').dataset.id`);
const typed = () => js<string>('document.activeElement.value ?? document.activeElement.textContent');

act('K settles and frees, X, Delete and Backspace turn down, also after a click on a button or a card', async () => {
  await click(picture('v3x0'));
  await page.key('k');
  assert.equal(await stateOf('v3x0'), 'picked');
  await click(button('Hoàn tác'));
  await page.key('k');
  assert.equal(await stateOf('v3x0'), 'picked', 'the button is off now, the keyboard was on it');
  await click('.percent');
  await page.key('K', SHIFT);
  assert.equal(await stateOf('v3x0'), 'new', 'the keyboard is on the button');
  await js('desk.canvas.zoomTo(2)');
  await page.key(' ');
  assert.equal(await js('desk.canvas.scale()'), 1, 'Space stays with the button');
  await click(button('Xuất'));
  await click('.export-card .title');
  for (const [key, state] of [['x', 'rejected'], ['x', 'new'], ['Delete', 'rejected'], ['Backspace', 'new']]) {
    // What is turned down is hidden and not chosen any more.
    await choose('v3x0');
    if (state === 'new') await js(`store.setView({ rejected: true, chosen: ['v3x0'] })`);
    await page.key(key);
    await page.sleep(40);
    assert.equal(await stateOf('v3x0'), state, key);
    await js('store.setView({ rejected: false })');
  }
  // What Unikey makes of an F behind an A. Both are sent at once: on a busy machine the second would come too late.
  await choose('v3x0');
  await page.key('a');
  await Promise.all([{ type: 'rawKeyDown', key: 'Backspace', code: 'Backspace' }, { type: 'keyDown', key: 'à', code: '', text: 'à' }].map((one) => page.send('Input.dispatchKeyEvent', one)));
  await page.sleep(100);
  assert.equal(await stateOf('v3x0'), 'new', 'nobody pressed that Backspace');
  assert.equal(await js('store.get().notices.at(-1).text'), 'Bộ gõ tiếng Việt đang bật nên phím tắt không ăn. Tắt bộ gõ rồi nhấn lại.');
});

test('letters that a program for typing Vietnamese makes, and those that a hand presses', () => {
  const is = (key: string, more = {}) => isRetyped({ key, metaKey: false, ctrlKey: false, altKey: false, ...more } as KeyboardEvent);
  assert.deepEqual(['ư', 'ơ', 'đ', 'Đ', 'à', 'ệ', 'â'].map((key) => is(key)), Array(7).fill(true));
  assert.deepEqual(['w', 'd', 'A', '[', 'я', 'å', 'Enter', ' '].map((key) => is(key)), Array(8).fill(false));
  assert.equal(is('â', { altKey: true }), false, 'Option makes such letters as well');
});

act('letters leave alone what is still to come, and do nothing without a choice', async () => {
  const id = await awaited();
  for (const ids of [[id], []]) {
    await choose(...ids);
    for (const key of ['k', 'x', 'r', 'n', 'l', 'Delete']) await page.key(key);
    assert.deepEqual([await isOpen(), await js('store.get().canUndo'), await chosen()], [false, false, ids]);
  }
  await choose('v3x0', id);
  await page.key('k');
  assert.equal(await stateOf('v3x0'), 'picked', 'the one that is there');
});

act('R, N, L and / open the box, and no letter falls into it', async () => {
  for (const key of ['r', 'n', '/', 'l']) {
    await choose('v1x1');
    await js(`desk.prompt.open('')`);
    await page.key('Escape');
    assert.equal(await isOpen(), false, 'Escape folds it');
    await page.key(key);
    assert.equal(await isOpen(), true, key);
    const text = await typed();
    assert.ok(text !== key && !text.endsWith(key === 'l' ? 'ăl' : ` ${key}`), `${key} is no text: “${text}”`);
    // The same key, held down.
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key === '/' ? 'Slash' : `Key${key.toUpperCase()}`, text: key, autoRepeat: true });
  }
  await page.key('Escape');
  await page.key('k');
  assert.equal(await stateOf('v1x1'), 'picked', 'the keyboard is back on the canvas');
  await choose('v1x1', 'v2x0');
  await page.key('l');
  assert.equal(await isOpen(), false, 'words come from one picture only');
});

act('Tab goes from picture to picture in the order of the list, elsewhere it is the browser\'s', async () => {
  const order = await js<string[]>(`store.get().open.items.flatMap((item) => item.variants).filter((one) => one.state !== 'rejected').map((one) => one.id)`);
  await page.key('Tab');
  assert.deepEqual(await chosen(), [order[0]], 'the first one, when none is chosen');
  await page.key('Tab');
  assert.deepEqual(await chosen(), [order[1]]);
  await page.key('Tab', SHIFT);
  await page.key('Tab', SHIFT);
  assert.deepEqual(await chosen(), [order.at(-1)], 'round the beginning');
  await click(picture(order[2]!));
  await page.key('Tab');
  assert.deepEqual(await chosen(), [order[3]], 'the keyboard is on the canvas');
  await choose(await awaited());
  await page.key('Tab');
  assert.deepEqual(await chosen(), [order[0]], 'what is still to come is passed over');
  await click(button('Xem hết'));
  await page.key('Tab');
  assert.deepEqual([await chosen(), await js(`document.activeElement.matches('.top .percent')`)], [[order[0]], true]);
});

act('the key for the search, held down, leaves the keyboard there', async () => {
  await choose('v3x0');
  await page.key('f', COMMAND);
  await see(`document.activeElement.id === 'items-find'`, 'the search');
  const modifiers = process.platform === 'darwin' ? 4 : 2;
  for (let n = 0; n < 3; n++) await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70, modifiers, autoRepeat: true });
  await page.type('ban');
  assert.deepEqual([await js(`document.querySelector('#items-find').value`), await stateOf('v3x0')], ['ban', 'new']);
});

act('a key that takes one or two pictures says so when there are more', async () => {
  await choose('v0x0', 'v1x1', 'v3x0');
  for (const key of ['v', 'l', 'e']) await page.key(key);
  assert.deepEqual(await js('store.get().notices.map(({ text }) => text)'), [
    'Mỗi lần chỉ so được hai ảnh. Chọn hai ảnh rồi nhấn V.', 'Mỗi lần chỉ lấy lại được câu mô tả của một ảnh. Chọn một ảnh rồi nhấn L.', 'Mỗi lần chỉ sửa được một ảnh. Chọn một ảnh rồi nhấn E.',
  ]);
  assert.deepEqual(await js(`[desk.prompt.isOpen(), document.querySelectorAll('dialog[open]').length]`), [false, 0]);
});

act('arrows move the chosen pictures, all of it one step back', async () => {
  const id = await awaited();
  const before = await places('v0x0', id);
  await choose('v0x0', id);
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown']) await page.key(key);
  await page.key('ArrowLeft', SHIFT);
  assert.deepEqual(await places('v0x0', id), before.map(([x, y]) => [x - 8, y + 1]));
  await page.key('z', COMMAND);
  assert.deepEqual(await places('v0x0', id), before);
  await click(button('Xuất'));
  await click('.export-card .title');
  await page.key('ArrowDown');
  assert.deepEqual(await places('v0x0', id), before, 'a card scrolls with them');
});

act('undo and redo, all, zoom, fit, list, search and export', async () => {
  const scale = () => js<number>('Math.round(desk.canvas.scale() * 100) / 100');
  const fitted = await scale();
  await choose('v3x0');
  await page.key('k');
  await page.key('z', COMMAND);
  assert.equal(await stateOf('v3x0'), 'new');
  await page.key('z', { mods: [COMMAND.mods, 'shift'] });
  assert.equal(await stateOf('v3x0'), 'picked');
  await page.key('z', { mods: 'ctrl' });
  await page.key('y', { mods: 'ctrl' });
  assert.equal(await stateOf('v3x0'), 'picked');
  await page.key('a', COMMAND);
  assert.equal((await chosen()).length, await js(`document.querySelectorAll('.tile').length`));
  await page.key('0', COMMAND);
  assert.equal(await scale(), 1);
  await page.key('=', COMMAND);
  assert.ok(await scale() > 1);
  await page.key('-', COMMAND);
  await page.key('-', COMMAND);
  assert.ok(await scale() < 1);
  await page.key('f');
  assert.equal(await scale(), fitted);
  await choose('v0x0');
  for (const key of ['F', '2']) {
    await page.key(key, SHIFT);
    assert.equal(await scale(), 2, key);
    await page.key('1', SHIFT);
    assert.equal(await scale(), fitted);
  }
  await page.key('p');
  assert.equal(await view('left'), 'items');
  await page.key('p');
  assert.equal(await view('left'), null);
  await js(`store.setView({ item: 'i3' })`);
  await page.key('f', COMMAND);
  assert.deepEqual([await view('left'), await view('item'), await js('document.activeElement.id')], ['items', null, 'items-find']);
  await page.key('p');
  await page.key('Escape');
  assert.equal(await view('left'), 'items', 'p is a letter there, and that Escape is for the field');
  await js('desk.canvas.focus()');
  await page.key('e', COMMAND);
  assert.deepEqual([await view('right'), await js(`document.activeElement.matches('.export-card')`)], ['export', true]);
  await page.key('e', COMMAND);
  assert.deepEqual([await view('right'), await js(`document.activeElement.matches('.canvas')`)], [null, true]);
});

act('Escape takes one thing at a time: the menu, the box, the choice, the right card, the left card', async () => {
  await js(`store.setView({ chosen: ['v0x0'], left: 'items', right: 'export' }); desk.prompt.open()`);
  await click(button('Tự xếp'));
  const now = () => js<unknown[]>(`[desk.menus.isOpen(), desk.prompt.isOpen(), store.get().view.chosen.length, store.get().view.right, store.get().view.left]`);
  if (!await isOpen()) await js('desk.prompt.open()');
  const left: unknown[][] = [];
  for (let n = 0; n < 6; n++) { await page.key('Escape'); left.push((await now()).slice(1)); }
  const rest = left.slice(left.findIndex(([box]) => !box));
  assert.deepEqual(rest.slice(0, 4), [[false, 1, 'export', 'items'], [false, 0, 'export', 'items'], [false, 0, null, 'items'], [false, 0, null, null]]);
});

act('no key works while somebody writes, in a window, in a menu or with an input method', async () => {
  const same = async (what: string) => {
    for (const key of ['k', 'x', 'p', 'Tab']) await page.key(key);
    assert.deepEqual([await stateOf('v3x0'), await view('left'), await chosen()], ['new', null, ['v3x0']], what);
  };
  await choose('v3x0');
  await js(`desk.prompt.open('')`);
  await page.key('k');
  assert.match(await typed(), /k$/, 'it is text');
  await page.key('Escape');
  await js(`document.querySelector('.canvas').focus()`);
  await page.key('?');
  assert.ok(await js(`document.querySelector('dialog.help').open`));
  await same('a window');
  await page.key('Escape');
  await see(`!document.querySelector('dialog.help')`, 'it is gone');
  assert.deepEqual(await chosen(), ['v3x0'], 'that Escape was for the window');
  await click(button('Tự xếp'));
  await same('a menu, which Tab closes');
  await js(`document.activeElement.blur()`);
  await js(`for (const more of [{ key: 'Process' }, { key: 'k', isComposing: true }])
    document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', bubbles: true, cancelable: true, ...more }))`);
  assert.equal(await stateOf('v3x0'), 'new', 'an input method');
  await page.key('k', { mods: 'alt' });
  assert.equal(await stateOf('v3x0'), 'new', 'Alt');
  await page.key('k');
  assert.equal(await stateOf('v3x0'), 'picked');
});

act('X and Delete on a frame that waits say how to give it up, a picture beside it is turned down', async () => {
  const id = await awaited();
  const texts = () => js<string[]>('store.get().notices.map((one) => one.text)');
  const clear = () => js('for (const { id } of store.get().notices) store.dismiss(id)');
  for (const key of ['x', 'Delete']) {
    await choose(id);
    await page.key(key);
    assert.deepEqual([await js('store.get().canUndo'), await texts()], [false, ['Ảnh này chưa về. Không cần nữa thì bấm chuột phải rồi chọn Bỏ chờ.']], key);
    await clear();
  }
  await choose();
  await page.key('x');
  assert.deepEqual(await texts(), [], 'nothing is chosen');
  await choose('v3x0', id);
  await page.key('x');
  assert.deepEqual([await stateOf('v3x0'), await texts()], ['rejected', ['Đã bỏ 1 ảnh khỏi canvas.']]);
});

act('E and C are for one picture: with two of them chosen the person hears so', async () => {
  await choose('v0x0', 'v3x0');
  await page.key('e');
  await page.key('c');
  assert.deepEqual(await js('store.get().notices.map((one) => one.text)'), [
    'Mỗi lần chỉ sửa được một ảnh. Chọn một ảnh rồi nhấn E.', 'Mỗi lần chỉ cắt được một ảnh. Chọn một ảnh rồi nhấn C.',
  ]);
  assert.deepEqual([await js(`document.querySelector('dialog.edit') === null && !desk.crop.isOn()`), await chosen()], [true, ['v0x0', 'v3x0']]);
  await choose();
  await page.key('e');
  assert.equal(await js('store.get().notices.length'), 2, 'nothing is chosen, nothing is meant');
});

act('the canvas has a frame for whoever comes to it with Tab while nothing is chosen, never for a mouse', async () => {
  const frame = () => js<string>(`getComputedStyle(document.querySelector('.canvas')).outlineStyle`);
  const isOnCanvas = () => js<boolean>(`document.activeElement.matches('.canvas')`);
  await js(`document.querySelector('.top button').focus()`);
  await page.key('Tab', SHIFT);
  assert.deepEqual([await isOnCanvas(), await chosen(), await frame()], [true, [], 'solid']);
  await page.key('Tab');
  assert.deepEqual([(await chosen()).length, await frame()], [1, 'none'], 'the ring of the picture says where the keyboard is');
  await page.key('Escape');
  assert.equal(await frame(), 'solid');
  await page.click(1300, 640);
  assert.equal(await frame(), 'none', 'a press on the ground');
  await js(`document.querySelector('.top button').focus()`);
  await page.key('Tab');
  await page.click(1300, 640);
  assert.deepEqual([await isOnCanvas(), await frame()], [true, 'none'], 'a press after a Tab elsewhere');
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
