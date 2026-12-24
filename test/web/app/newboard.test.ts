/** What a new board takes over from the one that was open. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { item, open, variant, world } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });

test('its sentence names no picture of the other board, so that everything can be asked for right away', async () => {
  const { store } = await open(world([{ slug: 'a', items: [item('i1', { name: 'Gấu', variants: [variant('v1')] })] }]));
  store.setBoard({ template: '<tên>, <mô tả>, giống @[v1], màu <màu>' });
  await store.createBoard('Phòng ngủ');
  assert.equal(store.get().open!.board.template, '<tên>, <mô tả>, giống Gấu, màu <màu>');
  const items = store.addItems([{ code: '', name: 'Giường', note: '', wanted: 1, size: null, start: 1 }]);
  assert.equal(store.planRequest({ kind: 'items', items, values: { màu: ['đỏ'] } }).problem, null);
  await store.openBoard('a');
  assert.match(store.get().open!.board.template, /giống @\[v1\]/, 'the other one keeps its own');
});
