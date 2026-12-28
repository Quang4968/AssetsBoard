/** The whole board stays in sight beside whatever opens, until somebody moves the view by hand. */
import assert from 'node:assert/strict';
import { act, atRest, js, open, page, see } from './commands.ts';

/** Whether every frame lies in the space that bars, cards and the box leave free. */
const ALL_SEEN = `(() => {
  const side = (name) => parseFloat(document.querySelector('#app').style.getPropertyValue('--inset-' + name));
  const [left, top, right, bottom] = [side('left'), side('top'), innerWidth - side('right'), innerHeight - side('bottom')];
  return [...document.querySelectorAll('.tile')].every((one) => { const r = one.getBoundingClientRect(); return r.left >= left && r.top >= top && r.right <= right && r.bottom <= bottom; });
})()`;
const scale = () => js<number>('desk.canvas.scale()');

act('after F, as after opening the board, the whole of it makes way for a card and comes back', async () => {
  await open('board=some&items=60');
  await see(ALL_SEEN, 'the board that was opened is seen whole');
  await page.wheel(700, 400, 90, 260);
  await page.key('f');
  await see(ALL_SEEN, 'and again after F');
  const large = await scale();
  // Longer than a card takes that opens by itself.
  await page.sleep(900);
  await page.key('p');
  await see(`${ALL_SEEN} && desk.canvas.scale() < ${large}`, 'beside the list');
  await page.key('p');
  await see(`${ALL_SEEN} && Math.abs(desk.canvas.scale() - ${large}) < 0.001`, 'as large as before without it');

  await page.wheel(700, 400, 0, 200);
  // It may still be on its way back from the list.
  await atRest();
  const moved = await js<string>(`document.querySelector('.world').style.transform`);
  await page.key('p');
  await page.sleep(500);
  assert.equal(await js(`document.querySelector('.world').style.transform`), moved, 'a view that was moved by hand stays');
});

act('a card that makes way for the open box does not shrink the pictures under the hands of whoever types', async () => {
  await open('board=some&items=60');
  await page.size(1000, 640);
  await page.key('p');
  await see(ALL_SEEN, 'the whole board beside the list');
  await page.sleep(900);
  const before = await scale();
  await js('desk.prompt.many()');
  await see('store.get().view.left === null', 'the list has made way');
  await page.sleep(500);
  assert.equal(await scale(), before);
  await page.key('Escape');
  await see(`${ALL_SEEN} && desk.canvas.scale() > ${before}`, 'the whole board in all of the space');
});
