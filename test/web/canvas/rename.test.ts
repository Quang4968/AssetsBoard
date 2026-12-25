/** A name that is typed where it stands on the canvas: the hand in its field, and what becomes of it when others change the board. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import type { Spot } from '../../../src/shared/types.ts';
import { act, js, middle, page, see, tile } from '../page.ts';
import { by, chosen, count, places, rects, start } from './motions.ts';

beforeEach(async () => { if (page) await start(); });

const GONE = 'Chỗ đang gõ vừa bị bỏ ở cửa sổ khác nên các chữ gõ tiếp không được ghi.';
const twice = async (at: Spot) => { await page.click(...at, { wait: 20 }); await page.click(...at, { count: 2 }); };
/** Opens the field and types a name in it. */
const type = async (id: string, text: string) => {
  await twice(await middle(`${tile(id)} .tile-name`));
  await page.type(text);
  assert.equal(await js(`document.querySelector('.tile-field').value`), text);
};
/** Where the text begins in the field. */
const text = async (): Promise<Spot> => { const [field] = await rects('.tile-field'); return [field!.x + 6, field!.y + field!.height / 2]; };
const marked = () => js<string>(`(({ value, selectionStart, selectionEnd }) => value.slice(selectionStart, selectionEnd))(document.querySelector('.tile-field'))`);
const texts = () => js<string[]>('store.get().notices.map((one) => one.text)');
/** Another window of the project takes an item away. */
const removeElsewhere = (id: string) => js(`{ const api = disk.api(); await api.loadBoard('do-choi'); await api.deleteItems('do-choi', ['${id}']); disk.tell(); }`);

act('finding an item goes from the field as well, and the name is saved', async () => {
  await type('v9x0', 'Chìa cũ');
  await page.key('f', { mods: process.platform === 'darwin' ? 'meta' : 'ctrl' });
  await see(`document.activeElement.id === 'items-find'`, 'the search');
  assert.equal(await js(`store.get().open.items.find(({ variants }) => variants.some(({ id }) => id === 'v9x0')).name`), 'Chìa cũ');
});

act('a click in the field puts the caret there, a drag and two clicks mark, and the picture stays where it is', async () => {
  await type('v9x0', 'một hai ba');
  const [at, before, zoom] = [await text(), await places('v9x0'), await js('desk.canvas.scale()')];
  await page.click(...by(at, 1, 0));
  assert.equal(await js(`document.querySelector('.tile-field').selectionStart`), 0);
  await page.type('số ');
  assert.equal(await js(`document.querySelector('.tile-field').value`), 'số một hai ba', 'it is typed there');
  await page.drag(...at, ...by(at, 170, 0));
  assert.equal(await marked(), 'số một hai ba');
  await twice(by(at, 6, 0));
  assert.match(await marked(), /^số ?$/);
  assert.deepEqual([await places('v9x0'), await js('placed'), await chosen(), await js('desk.canvas.scale()'), await count('.marquee')], [before, [], ['v9x0'], zoom, 0]);
  await page.key('Enter');
  assert.equal(await js('store.get().open.items[9].name'), 'số một hai ba');
});

act('the item of the name goes in another window: what is typed on does nothing, and the person is told once', async () => {
  await type('v9x0', 'Chìa');
  await page.key('a');
  await removeElsewhere('i9');
  await see(`!document.querySelector('.tile-field')`, 'the field is gone');
  await js(`store.setView({ chosen: ['v3x0'] })`);
  const before = await js('JSON.stringify(store.get().open)');
  for (const key of ['a', 'x', 'k', 'Backspace', 'p']) await page.key(key);
  await page.sleep(80);
  assert.deepEqual([await js('JSON.stringify(store.get().open)') === before, await js('store.get().view.left'), await texts()], [true, null, [GONE]]);
  await page.sleep(1250);
  await page.key('x');
  assert.equal(await js(`store.get().open.items[3].variants[0].state`), 'rejected', 'a moment later it is a key again');
});

act('the same when the last thing in the field was a click', async () => {
  await type('v9x0', 'Chìa');
  await page.click(...by(await text(), 8, 0));
  await removeElsewhere('i9');
  await see(`!document.querySelector('.tile-field')`, 'the field is gone');
  const before = await js('JSON.stringify(store.get().open)');
  await page.key('a');
  assert.deepEqual([await js('JSON.stringify(store.get().open)') === before, await texts()], [true, [GONE]]);
});

act('a press elsewhere saves the name, and what is typed after it is for the page', async () => {
  await type('v9x0', 'Chìa khoá');
  await page.click(...await middle(tile('v3x0')));
  assert.equal(await js('store.get().open.items[9].name'), 'Chìa khoá');
  // Else the item would stay: a change here counts for more than a removal there.
  await js('store.flush()');
  await removeElsewhere('i9');
  await see(`!document.querySelector('${tile('v9x0')}')`, 'it is gone');
  await page.key('k');
  assert.deepEqual([await js(`store.get().open.items[3].variants[0].state`), await texts()], ['picked', []]);
});

act('a picture that is pasted while a name is typed goes to its item, text goes into the field', async () => {
  await type('v9x0', 'Chìa');
  await js(`window.brought = []; desk.act.bring = async (files, at, onto) => { brought.push(onto ?? 'asks'); }`);
  const paste = (fill: string) => js<boolean>(`(() => { const clip = new DataTransfer(); ${fill};
    return document.activeElement.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clip })); })()`);
  assert.equal(await paste(`clip.items.add(new File(['x'], 'image.png', { type: 'image/png' }))`), false);
  assert.equal(await paste(`clip.setData('text/plain', 'Gấu\\nBình')`), true, 'the browser puts it into the field');
  assert.deepEqual([await js('brought'), await js('store.get().view.pasting'), await js(`document.activeElement.matches('.tile-field')`)], [['v9x0'], null, true]);
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
