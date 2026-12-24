/** Work in the window for touching up counts as unsaved for the browser and for the host, though the board knows nothing of it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browser, item, open, settle, world } from '../app/fake.ts';

test('the host hears of unsaved work once, and that it is over only when the board is saved as well', async () => {
  const { leave } = browser();
  const { store, frame } = await open(world([{ slug: 'a', items: [item('i1')] }]));
  const dirty = () => frame.posted.splice(0).flatMap((message) => (message.type === 'dirty' ? [message.dirty] : []));
  assert.deepEqual([dirty().at(-1) ?? false, leave()], [false, false]);
  store.setUnsaved(true);
  store.setUnsaved(true);
  assert.deepEqual([dirty(), leave()], [[true], true]);
  store.editItem('i1', { name: 'Gấu' });
  await store.flush();
  await settle();
  assert.deepEqual([dirty(), leave()], [[], true], 'the board is saved, the picture is not');
  store.editItem('i1', { name: 'Gấu bông' });
  store.setUnsaved(false);
  assert.deepEqual([dirty(), leave()], [[], true], 'the other way round');
  await store.flush();
  await settle();
  assert.deepEqual([dirty(), leave()], [[false], false]);
});
