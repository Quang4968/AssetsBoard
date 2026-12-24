/** Pictures that are let go where there is no canvas: over the list, another card, a bar or the box. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import type { Id, Spot } from '../../../src/shared/types.ts';
import { act, js, middle, page, press as pressButton, rectOf, said, see, tile } from '../page.ts';
import { row } from '../panels/itemspage.ts';
import { by, chosen, corner, mouse, places, press, rects, rest, start } from './motions.ts';

/** With the list open beside the board. */
beforeEach(async () => { if (page) { await start(); await js(`store.setView({ left: 'items' })`); await rest(); } });

const ROW = 42;
const itemOf = (id: Id) => js<Id>(`store.get().open.items.find(({ variants }) => variants.some((one) => one.id === '${id}')).id`);
const marked = () => js<Id[]>(`[...document.querySelectorAll('.receiving')].map((one) => one.dataset.id)`);
const awaited = () => js<Id>(`document.querySelector('.tile.waiting').dataset.id`);
/** Takes a picture and carries it to a point of the window. */
const carry = async (id: Id, to: Spot) => {
  const at = await middle(tile(id));
  await mouse('Pressed', at);
  await mouse('Moved', by(at, 10, 0), 'alt');
  await mouse('Moved', to, 'alt');
};
const drop = async (id: Id, to: Spot) => { await carry(id, to); await mouse('Released', to, 'alt'); };
/** Waits until a picture is drawn where the board has it. */
const lies = (id: Id, what: string) => see(`(() => { const r = ${rectOf(tile(id))}; const [x, y] = desk.canvas.spotAt({ clientX: r.x, clientY: r.y });
  const [left, top] = store.get().open.layout.places['${id}']; return Math.hypot(x - left, y - top) * desk.canvas.scale() < 2; })()`, what);

act('over a card, a bar or the box pictures go back to where they were', async () => {
  await js(`store.setView({ right: 'export' })`);
  await rest();
  await press('v3x0');
  await press('v5x0', 'shift');
  const before = await places('v3x0', 'v5x0');
  for (const at of ['.items-card .left-tabs', '.items-foot', '.export-card .title', '.top .bar', '.prompt', 'the open box']) {
    if (at === 'the open box') await js('desk.prompt.open()');
    await rest();
    await drop('v3x0', await middle(at === 'the open box' ? '#prompt-text' : at));
    await lies('v3x0', `back from ${at}`);
  }
  assert.deepEqual([await places('v3x0', 'v5x0'), await js('placed'), await chosen(), await js('store.get().notices')], [before, [], ['v3x0', 'v5x0'], []]);
});

act('over a row of the list it is marked, its item gets all that are chosen, and one step takes that back', async () => {
  await press('v3x0');
  await press('v5x0', 'shift');
  const [to, before] = [await middle(row('i7')), await places('v3x0', 'v5x0')];
  await carry('v3x0', by(to, 0, ROW));
  assert.deepEqual(await marked(), ['i8']);
  await mouse('Moved', to, 'alt');
  assert.deepEqual(await marked(), ['i7'], 'only the one under the pointer');
  await mouse('Released', to, 'alt');
  assert.deepEqual([await itemOf('v3x0'), await itemOf('v5x0'), await marked(), await said()], ['i7', 'i7', [], 'Đã chuyển 2 ảnh sang “Đèn bàn”.']);
  await lies('v3x0', 'it lies where it was');
  assert.deepEqual([await places('v3x0', 'v5x0'), await js('placed'), await chosen()], [before, [], ['v3x0', 'v5x0']]);
  await pressButton('Hoàn tác', '.notice');
  assert.deepEqual([await itemOf('v3x0'), await itemOf('v5x0')], ['i3', 'i5']);
});

act('over a card, which hides them, what is carried is seen beside the pointer', async () => {
  const inHand = `document.querySelector('.hand')`;
  await press('v3x0');
  await press('v5x0', 'shift');
  const to = await middle(row('i7'));
  await carry('v3x0', to);
  await see(`!${inHand}.hidden && ${inHand}.querySelector('img').naturalWidth > 0`, 'the picture at the pointer');
  assert.deepEqual(await js(`[${inHand}.innerText, ${inHand}.getBoundingClientRect().x > ${to[0]}]`), ['2', true]);
  await mouse('Moved', [760, 470], 'alt');
  await see(`${inHand}.hidden`, 'over the canvas they are seen themselves');
  await mouse('Moved', to, 'alt');
  await see(`!${inHand}.hidden`, 'back over the list');
  await page.key('Escape');
  assert.equal(await js(`${inHand}.hidden`), true);
  await mouse('Released', to, 'alt');
});

act('the mark goes along when the list moves under the pictures', async () => {
  const to = await middle(row('i7'));
  await carry('v3x0', to);
  await page.wheel(...to, 0, 3 * ROW);
  await see(`document.querySelector('${row('i10')}').matches('.receiving')`, 'the list was scrolled');
  assert.deepEqual(await marked(), ['i10']);
  await js(`store.removeItems(['i10'])`);
  await see(`document.querySelector('${row('i11')}').matches('.receiving')`, 'its row went away');
  await mouse('Released', to, 'alt');
  assert.deepEqual([await itemOf('v3x0'), await said()], ['i11', 'Đã chuyển ảnh sang “Ấm nước”.']);
});

act('in a list that is searched the row that shows there gets them', async () => {
  await page.click('#items-find');
  await page.type('đèn');
  await see(`document.querySelectorAll('.item-row:not([hidden])').length < 3`, 'the list is short');
  await drop('v3x0', await middle('.item-row:not([hidden])'));
  assert.deepEqual([await itemOf('v3x0'), await js('document.querySelector("#items-find").value')], ['i7', 'đèn']);
});

act('to its own item nothing goes and nothing is said, and a frame that waits stays with its item', async () => {
  const waits = await awaited();
  const before = await places('v3x0', waits);
  for (const id of ['v3x0', waits]) { await drop(id, await middle(row('i3'))); await lies(id, `${id} is back`); }
  assert.deepEqual([await places('v3x0', waits), await js('store.get().notices'), await js('store.get().canUndo')], [before, [], false]);
  await js(`store.setView({ chosen: ['v7x0', '${waits}', 'v3x0'] })`);
  await drop('v3x0', await middle(row('i7')));
  assert.deepEqual([await itemOf('v3x0'), await said()], ['i7', 'Đã chuyển ảnh sang “Đèn bàn”.'], 'one of the three is new there');
  await js(`document.querySelector('${row('i12')}').scrollIntoView()`);
  await press('v3x0');
  await drop('v3x0', await middle(row('i12')));
  assert.deepEqual([await itemOf('v3x0'), await js(`document.querySelector('${tile(waits)}').matches('.waiting')`)], ['i12', true], 'beside what it still waits for');
});

act('Escape, another window and a release nobody heard give nothing away', async () => {
  const to = await middle(row('i7'));
  const ways = { Escape: () => page.key('Escape'), 'another window': () => js(`window.dispatchEvent(new Event('blur'))`), 'no button is down': () => page.move(...to) };
  for (const [what, lose] of Object.entries(ways)) {
    await carry('v3x0', to);
    assert.deepEqual(await marked(), ['i7']);
    await lose();
    assert.deepEqual(await marked(), [], what);
    await mouse('Moved', by(to, 0, ROW));
    await mouse('Released', by(to, 0, ROW));
    await lies('v3x0', what);
  }
  assert.deepEqual([await itemOf('v3x0'), await js('placed'), await js('store.get().notices'), await js('store.get().view.left')], ['i3', [], [], 'items']);
});

act('a pointer that leaves the window over a row and comes back still holds the pictures', async () => {
  const to = await middle(row('i7'));
  await carry('v3x0', to);
  await mouse('Moved', [-30, to[1]], 'alt');
  assert.deepEqual(await marked(), []);
  await mouse('Moved', to, 'alt');
  assert.deepEqual(await marked(), ['i7']);
  await mouse('Released', to, 'alt');
  assert.equal(await itemOf('v3x0'), 'i7');
});

act('under the whole card the canvas lies still, only beside it at the edge of the window it comes along', async () => {
  const [card] = await rects('.items-card');
  await carry('v3x0', [700, 500]);
  const still = await corner();
  for (const down of [12, 60, 95, 300, card!.height - 10]) {
    await mouse('Moved', [card!.x + 6, card!.y + down], 'alt');
    await page.sleep(80);
    assert.deepEqual(await corner(), still, `${down} px below its top`);
  }
  await mouse('Moved', [4, 400], 'alt');
  await see(`desk.canvas.spotAt({ clientX: 0, clientY: 0 })[0] < ${still[0] - 20}`, 'it comes along');
  await page.key('Escape');
});

act('on a small window, where the list lies over the board, it is the same', async () => {
  await page.size(560, 800);
  await see(`document.querySelector('.panels').dataset.room === 'small'`, 'a small window');
  await rest();
  const id = await js<Id>(`[...document.querySelectorAll('.tile.new, .tile.picked')].find((one) => { const r = one.getBoundingClientRect(); return r.x > 330 && r.right < 550 && r.y > 200; }).dataset.id`);
  const before = await places(id);
  await drop(id, await middle('.items-foot'));
  await lies(id, 'back');
  assert.deepEqual(await places(id), before);
  await drop(id, await middle(row('i3')));
  assert.equal(await itemOf(id), 'i3');
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
