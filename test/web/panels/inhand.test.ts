/** What a person has in hand and would be gone with the page: an update waits for it. */
import assert from 'node:assert/strict';
import { act, begin, choose, js, page, press, type } from './promptpage.ts';

const isInHand = () => js<boolean>(`(await import('../app/desk.js')).isInHand(desk)`);

act('words in the box, a frame and an open window hold an update back, an empty page does not', async () => {
  assert.equal(await isInHand(), false);
  await choose('v0x0');
  await begin();
  assert.equal(await isInHand(), true, 'somebody is about to write');
  await type('to');
  await page.key('Escape');
  assert.deepEqual([await js('desk.prompt.isOpen()'), await isInHand()], [false, true], 'words that were not sent stand in the folded box');
  await begin();
  await press('Chép yêu cầu');
  await page.until(`store.get().open.requests.length > 0`);
  await page.key('Escape');
  await page.until(`!desk.prompt.isOpen()`);
  assert.equal(await isInHand(), false, 'they were sent');
  await js('desk.prompt.many()');
  await page.key('Escape');
  await page.until(`!desk.prompt.isOpen()`);
  assert.deepEqual([await js(`document.querySelector('#prompt-text').value !== ''`), await isInHand()], [true, false], 'the sentence of the board is saved with it');

  await choose('v0x0');
  await js(`desk.act.crop('v0x0')`);
  assert.equal(await isInHand(), true, 'a frame lies on a picture');
  await js('desk.crop.leave()');
  await js(`desk.act.edit('v0x0')`);
  assert.equal(await isInHand(), true, 'the window for touching up is open');
});
