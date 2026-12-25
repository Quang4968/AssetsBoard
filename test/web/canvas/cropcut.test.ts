/** What comes of a frame around a part of a picture: the very same pixels as a new version, or nothing at all. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import type { Id } from '../../../src/shared/types.ts';
import { act, click, js, open, page, press as pressButton, see, tile, visible } from '../page.ts';
import { bar, begin, frame, IS_ON, IS_OVER, isThere, picture, pull, shape } from './cropping.ts';
import { chosen, press, rects, rest } from './motions.ts';

beforeEach(async () => { if (page) await open(); });
const versions = () => js<Id[]>('store.get().open.items[5].variants.map(({ id }) => id)');
const notices = () => js<string[]>('store.get().notices.map(({ text, undoes }) => text + (undoes ? " [Hoàn tác]" : ""))');
const DONE = 'Ảnh đã cắt nằm cạnh ảnh gốc, ảnh gốc giữ nguyên. [Hoàn tác]';
/** Compares a part with the place it was cut from, pixel by pixel: its size, and how many are not the same. */
const compared = (whole: Id, part: Id, [left, top]: number[]) => js<number[]>(`await (async () => {
  const [from, to] = [await store.openPicture('${whole}'), await store.openPicture('${part}')];
  let others = 0;
  for (let y = 0; y < to.height; y++) for (let x = 0; x < to.width * 4; x++) if (to.data[y * to.width * 4 + x] !== from.data[(y + ${top}) * from.width * 4 + ${left} * 4 + x]) others++;
  return [to.width, to.height, others]; })()`);
/** The disk takes its time over the next picture, until \`letGo\`. */
const hold = () => js(`disk.before = (call) => (call.startsWith('putPicture') ? new Promise((done) => { window.release = done; }) : undefined)`);
const letGo = () => js('disk.before = () => undefined; release()');

act('what is cut out has the very pixels of the file inside of the frame, also where they are see-through', async () => {
  const id = await picture(133, 97, true);
  await js(`desk.act.crop('${id}')`);
  await isThere();
  await pull('nw', 18, 4);
  await pull('se', -31, -9);
  await page.key('ArrowRight');
  const at = await frame();
  assert.deepEqual([at, (await bar())[1]], [[32, 14, 90, 78], '58×64 px']);
  await page.key('Enter');
  await see(IS_OVER, 'it is cut');
  const [, , part] = await versions() as [Id, Id, Id];
  assert.deepEqual(await compared(id, part, at), [58, 64, 0]);
  assert.deepEqual(await js(`(({ width, height, parent, state }) => [width, height, parent, state])(store.get().open.items[5].variants[2])`), [58, 64, id, 'new']);
});

act('what counts is the file as it is, not the size that is noted on the board', async () => {
  await js(`desk.act.crop('v2x0')`);
  await isThere();
  assert.deepEqual([await js(`(({ width, height }) => [width, height])(store.get().open.items[2].variants[0])`), (await bar())[1]], [[800, 600], '320×240 px']);
  const at = await frame();
  await shape('1:1');
  await pull('all', 31, 17);
  const now = await frame();
  assert.notDeepEqual(now, at);
  await page.key('Enter');
  await see(IS_OVER, 'after a press in the bar Enter cuts');
  assert.deepEqual(await compared('v2x0', (await chosen())[0]!, now), [277, 277, 0]);
});

act('the new one is chosen beside the old one, both are seen, and one step takes it back', async () => {
  const id = await begin();
  const before = await js('JSON.stringify(store.get().open.items[5].variants)');
  await pressButton('Cắt', '.crop-bar');
  await see(IS_OVER, 'it is cut');
  await rest();
  const [, , part] = await versions() as [Id, Id, Id];
  assert.deepEqual([await chosen(), await notices(), await js('document.activeElement.className')], [[part], [DONE], 'canvas']);
  const [old, made, box] = await rects(tile(id), tile(part), '.prompt');
  assert.ok([old!, made!].every((one) => one.x > 0 && one.right < 1440 && one.y > 60 && one.bottom < box!.y), 'both in the free space');
  await pressButton('Hoàn tác', '.notice');
  assert.deepEqual([await js('JSON.stringify(store.get().open.items[5].variants)'), await chosen(), await notices()], [before, [], []]);
});

act('while it is being cut nothing can be pressed twice or changed, and a card that opens meanwhile does not stop it', async () => {
  const id = await begin();
  await hold();
  await page.key('Enter');
  await see('window.release', 'it is being written');
  assert.deepEqual([(await bar()).at(-1), await js(`${visible('.crop-bar button')}.every((one) => one.disabled)`), await js(`document.querySelector('.crop').ariaBusy`)], ['Đang cắt', true, 'true']);
  for (const key of ['Enter', 'ArrowDown', 'Escape']) await page.key(key);
  await pull('se', -20, -20);
  assert.deepEqual([await frame(), await js(IS_ON)], [[12, 9, 108, 81], true]);
  await js(`store.setView({ left: 'items' })`);
  await see(IS_OVER, 'the list has taken its place');
  await letGo();
  await see('store.get().notices.length === 1', 'it is told');
  // A second one would come after the first.
  await page.sleep(200);
  assert.deepEqual([(await versions()).length, await notices(), await chosen()], [3, [DONE], [id]], 'one, and the choice is left to the person');
});

act('an error is told and the frame stays; what was told goes with the next press, or with the frame', async () => {
  const EMPTY = 'Trong khung cắt không có gì. Kéo khung vào chỗ có hình rồi cắt lại.';
  await js(`desk.act.crop('v3x0')`);
  await isThere();
  const [before, words] = [await frame(), await bar()];
  await js(`disk.before = (call) => { if (call.startsWith('putPicture')) throw new Error('Ổ đĩa đã đầy.'); }`);
  await page.key('Enter');
  await see('store.get().notices.length === 1', 'it is told');
  assert.deepEqual([await notices(), await js(IS_ON), await frame(), await bar()], [['Ổ đĩa đã đầy.'], true, before, words]);
  await js('disk.before = () => undefined');
  // A corner of the picture where nothing is.
  await pull('nw', -200, -200);
  await pull('se', -600, -600);
  await page.key('Enter');
  await see(`store.get().notices.some(({ text }) => text.startsWith('Trong'))`, 'nothing is in it');
  assert.deepEqual([await notices(), await js(IS_ON)], [[EMPTY], true]);
  await page.key('Escape');
  assert.deepEqual([await js(IS_OVER), await notices()], [true, []]);
  await js(`desk.act.crop('v3x0')`);
  await isThere();
  await page.key('Enter');
  await see(IS_OVER, 'it is cut');
  assert.deepEqual([await js('store.get().open.items[3].variants.length'), await notices()], [3, [DONE]]);
});

act('taken back while it is on its way, nobody is told that it is there', async () => {
  await begin();
  await hold();
  await page.key('Enter');
  await see('window.release', 'it is being written');
  await js('store.undo()');
  await letGo();
  await see(IS_OVER, 'over');
  await page.sleep(50);
  assert.deepEqual([(await versions()).length, await notices()], [2, []]);
});

act('a frame around the whole picture cuts nothing: the button is off, and Enter does nothing', async () => {
  await begin();
  await pull('nw', -50, -50);
  await pull('se', 50, 50);
  assert.deepEqual([(await bar())[1], await js(`document.querySelector('.crop-bar .main').disabled`)], ['120×90 px · cả ảnh', true]);
  await page.key('Enter');
  assert.deepEqual([await js(IS_ON), (await versions()).length], [true, 2]);
});

const changed = (change: string) => `{ const { items } = disk.boards.get('do-choi'); ${change}; disk.emit({ type: 'changed', slug: 'do-choi' }); }`;
const without = `const row = items.get('i5'); items.set('i5', { ...row, variants: row.variants.slice(0, 1) })`;
/** Everything that ends it by itself, as code for the page. */
const ENDS: [what: string, code: string][] = [
  ['another window takes the picture away', changed(without)],
  ['another window turns it down, so it is hidden', changed(`const row = items.get('i5'); items.set('i5', { ...row, variants: row.variants.map((one, n) => (n ? { ...one, state: 'rejected' } : one)) })`)],
  ['another board is opened', `store.openBoard('phong-ngu')`],
  ['another window writes the project', `disk.writer = false; disk.emit({ type: 'writer', writer: false })`],
  ['a card is opened', `store.setView({ right: 'export' })`],
  ['another picture is chosen in the list', `store.setView({ chosen: ['v1x0'] })`],
];
act('it goes without a trace when what it lies on goes, or something else comes', async () => {
  for (const [what, code] of ENDS) {
    await open();
    await begin();
    await pull('e', -20, 0);
    await js('for (const { id } of store.get().notices) store.dismiss(id); store.flush()');
    await js(code);
    await see(IS_OVER, what);
    await page.sleep(50);
    assert.deepEqual([await notices(), await js(`document.querySelector('.crop-paper > img').hasAttribute('src')`)], [[], false], what);
  }
});

act('the box ends it as it opens, also with the list of items, and has the keyboard', async () => {
  const id = await begin();
  for (const code of [`desk.prompt.many(['i3'])`, `desk.act.again(['${id}'])`]) {
    await js(`desk.act.crop('${id}')`);
    await isThere();
    await js(code);
    assert.deepEqual([await js(IS_OVER), await js('desk.prompt.isOpen()'), await js('document.activeElement.id')], [true, true, 'prompt-text'], code);
  }
  await js(`desk.act.crop('${id}')`);
  await isThere();
  assert.equal(await js('desk.prompt.isOpen()'), false, 'and the frame folds the box');
});

act('it is in nobody’s view, and a card that stood there before stays beside it', async () => {
  const id = await picture(120, 90);
  await js(`store.setView({ left: 'items', chosen: ['${id}'] })`);
  const before = await js('JSON.stringify(store.get().view)');
  await js(`desk.act.crop('${id}')`);
  await isThere();
  await pull('e', -20, 0);
  assert.equal(await js('JSON.stringify(store.get().view)'), before);
  const [card, paper] = await rects('.items-card', '.crop-paper');
  assert.ok(paper!.x > card!.right, 'the picture is shown beside the card');
  await click('#items-find');
  await page.key('Enter');
  await page.key('ArrowLeft');
  assert.deepEqual([await js(IS_ON), await frame()], [true, [12, 9, 88, 81]], 'a field has its keys for itself');
  await page.key('Escape');
  await page.key('ArrowLeft');
  assert.deepEqual([await js(IS_ON), await frame()], [true, [11, 9, 87, 81]], 'that Escape left the field');
  await js('store.setView({ left: null })');
  await page.sleep(50);
  assert.equal(await js(IS_ON), true, 'to put a card away is no reason to end');
});

act('a file that is not there and a project that is only read say why, and nothing begins', async () => {
  await js(`for (const folder of ['images', 'thumbs']) disk.boards.get('do-choi').pictures.delete(folder + '/v3x0.png')`);
  await js(`desk.act.crop('v3x0')`);
  await see('store.get().notices.length === 1', 'why');
  assert.deepEqual([(await notices())[0]!.startsWith('Không mở được file v3x0.png'), await js(IS_OVER)], [true, true]);
  await open('reading');
  // The browser tells of the missing file as well, on a busy machine a little later.
  page.errors.splice(0, Infinity, ...page.errors.filter((one: string) => !one.includes('blob:nodedata:gone')));
  await press('v3x0');
  await page.key('c');
  assert.deepEqual([(await notices())[0]!.startsWith('Asset Board khác đang mở'), await js(IS_OVER)], [true, true]);
});

act('in a small and in a low window all of it can be seen and reached', async () => {
  for (const [width, height] of [[560, 420], [360, 640], [1180, 760]] as const) {
    await open('', [width, height]);
    const id = await picture(120, 90);
    await js(`store.setView({ left: 'items' })`);
    await js(`desk.act.crop('${id}')`);
    await isThere();
    const [paper, below, top] = await rects('.crop-paper', '.crop-bar', '.top');
    assert.ok(paper!.x > 0 && paper!.right < width && paper!.y > top!.bottom && paper!.bottom < below!.y && below!.bottom < height && paper!.width > 150, `${width}x${height}: ${JSON.stringify([paper, below])}`);
    const hidden = await js(`[...document.querySelectorAll('[data-grip], .crop-bar button')].filter((one) => { const r = one.getBoundingClientRect(); return !one.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }).map((one) => one.outerHTML)`);
    assert.deepEqual(hidden, [], `${width}x${height}`);
  }
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
