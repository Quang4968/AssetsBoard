/** In a small and low window a card, the open box and what is told do not hide each other. */
import assert from 'node:assert/strict';
import { act, js, open, page, settled } from './page.ts';

/** Whether the pointer reaches the middle of it. */
const reaches = (at: string) => js<boolean>(`(() => { const el = document.querySelector(${JSON.stringify(at)}); const r = el.getBoundingClientRect();
  return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })()`);
const ticks = () => js<number>(`document.querySelectorAll('.many tbody input:checked').length`);

act('a card and the open box make way for each other, and what was ticked stays', async () => {
  await open('', 700, 420);
  await js('desk.prompt.many()');
  await settled();
  const all = await ticks();
  await page.click('.many tbody tr');
  await js(`store.setView({ left: 'items' })`);
  await settled();
  assert.deepEqual([await js('desk.prompt.isOpen()'), await reaches('.items-foot .btn')], [false, true], 'the list can be used');
  await page.click('.prompt-line');
  await settled();
  assert.deepEqual([await js('desk.prompt.isOpen()'), await js('store.get().view.left'), await ticks()], [true, null, all - 1]);
});

act('an error is seen over the box and over a card; a card that opens later lies over it', async () => {
  await open('', 700, 420);
  await js('desk.prompt.many()');
  await settled();
  await js(`store.notify('error', 'Chưa lưu được.')`);
  await settled();
  assert.ok(await reaches('.notice.error .icon-btn'), 'over the box');
  await js(`store.setView({ right: 'export' })`);
  await settled();
  assert.ok(await reaches('.export-card .card-head .icon-btn'), 'under the card');
  await js(`store.notify('error', 'Chưa xuất được.')`);
  await settled();
  assert.ok(await reaches('.notice.error:last-child .icon-btn'), 'told while the card was open');
});
