/** What the store does when somebody else was at work between a deed and the way back, and with pictures that nobody can see. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bring, item, open, outside, style, variant, world } from './fake.ts';

test('a style that somebody else has chosen since stays', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1')], board: { styleId: 'mem' } }], [style('mem'), style('two'), style('three')]));
  at.store.setBoard({ styleId: 'two' });
  await at.store.flush();
  await outside(at.disk, () => { const a = at.disk.boards.get('a')!; a.board = { ...a.board, styleId: 'three' }; });
  at.store.undo();
  assert.equal(at.store.get().open!.board.styleId, 'three');
});

test('a picture that a person laid on another lies there again when it is taken back', async () => {
  const square = { width: 300, height: 300 };
  const at = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1', square), variant('v2', square)] })], places: { v1: [0, 0], v2: [40, 40] } }]));
  at.store.toggleReject(['v2']);
  at.store.toggleReject(['v2']);
  assert.deepEqual(at.store.get().open!.layout.places, { v1: [0, 0], v2: [40, 40] });
  at.store.toggleReject(['v2']);
  at.store.place({ v1: [60, 60] });
  at.store.toggleReject(['v2']);
  assert.notDeepEqual(at.store.get().open!.layout.places.v2, [40, 40], 'something has come there since');
});

test('pictures of an item that was taken back are no news, and are there when it comes back', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1')], board: { variants: 2 } }]));
  await at.store.makeRequest({ kind: 'new', text: 'Gấu, nâu' });
  at.store.undo();
  at.store.undo();
  for (const { file } of at.store.get().open!.requests[0]!.shots) await bring(at.disk, file, 'x');
  assert.ok(!at.texts().some((text) => text.startsWith('Đã nhận')), at.texts().join());
  at.store.redo();
  assert.equal(at.store.get().open!.items[1]!.variants.length, 2);
});
