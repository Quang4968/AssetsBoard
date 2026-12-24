/** What one part of the window for touching up makes of the work of another: only the real one has them all. */
import assert from 'node:assert/strict';
import { press } from '../page.ts';
import { act, canUndo, colour, COMMAND, edit, inHand, js, open, page, paint, see, spot, take } from './brushpage.ts';

const isClosed = () => see(`document.querySelector('dialog.edit') === null`, 'the window is closed');

act('a colour that is pressed goes to the letters in hand, and they stay in hand', async () => {
  await open();
  await take('t');
  await page.click(...await spot([150, 200]));
  await page.type('ABC');
  await page.key('Enter');
  await take('v');
  await page.click(...await spot([150, 200]));
  const before = await colour();
  await page.click('.edit-swatches [aria-pressed="false"]');
  assert.deepEqual([await inHand(), await js(`document.querySelector('.edit-own[data-tool="move"] .letters-field').checkVisibility()`)], ['move', true]);
  assert.notEqual(await colour(), before);
  await page.key('z', COMMAND);
  assert.equal(await colour(), before, 'it was the letters that took it');
  // Without letters or an area the next thing is a stroke.
  await page.key('Escape');
  await page.click('.edit-swatches [aria-pressed="false"]');
  assert.equal(await inHand(), 'brush');
});

act('work that is brought back can know of fewer versions than there are: what is lost comes from the first picture then', async () => {
  await open();
  await js(`document.querySelector('dialog.edit').close()`);
  await isClosed();
  await edit('v0x1');
  await take('v');
  await press('Xoay 90°', '.edit-bar');
  await page.key('Escape');
  await press('Không lưu', '.edit-ask');
  await isClosed();
  await js(`await store.addTouchedUp('v0x1', { data: new Uint8ClampedArray(40 * 40 * 4).fill(200), width: 40, height: 40 }, false)`);
  await edit('v0x1');
  await take('y');
  const list = `document.querySelector('.edit-own[data-tool="restore"] select')`;
  await js(`{ const list = ${list}; list.selectedIndex = 2; list.dispatchEvent(new Event('change')); }`);
  assert.equal(await js(`${list}.value`), 'Bản 3');
  await press('Lấy lại', '.edit-said');
  await paint([[100, 200], [200, 200]]);
  assert.deepEqual([await js(`${list}.value`), await canUndo()], ['Ảnh lúc mở', true]);
});
