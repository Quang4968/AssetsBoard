import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShotState } from '../../../src/shared/types.ts';
import { bring, item, open, request, shot, style, variant, world } from './fake.ts';

const REASON = 'Hết lượt tạo ảnh, thử lại sau 13:00';
/** A board on which a picture was settled on last, and a request after that. */
async function after(...states: ShotState[]) {
  const shots = states.map((state, n) => shot(`R001-s0${n + 1}`, ['i1'], { state, reason: state === 'failed' ? REASON : null }));
  const page = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1')] })], requests: [request('R001', shots)] }]));
  page.store.togglePick(['v1']);
  const board = () => page.store.get().open!;
  return { ...page, settled: () => board().items[0]!.variants[0]!.state, states: () => board().requests.flatMap((one) => one.shots.map(({ state }) => state)) };
}

test('given up on by hand: undo waits for it again and does not touch the step before it', async () => {
  const { store, states, settled } = await after('waiting', 'failed', 'done');
  store.stopRequest('R001');
  assert.deepEqual(states(), ['cancelled', 'cancelled', 'done']);
  store.undo();
  assert.deepEqual([states(), settled()], [['waiting', 'failed', 'done'], 'picked']);
  store.redo();
  assert.deepEqual([states(), settled()], [['cancelled', 'cancelled', 'done'], 'picked']);
  store.undo();
  store.undo();
  assert.deepEqual([states(), settled()], [['waiting', 'failed', 'done'], 'new']);
});

test('refused by the tool: undo takes the request back and not the picture that was settled on before', async () => {
  const { store, disk, states, settled } = await after();
  await store.makeRequest({ kind: 'again', pictures: ['v1'], wish: 'cán gỗ', together: false });
  for (const { file } of store.get().open!.requests.at(-1)!.shots) await bring(disk, file.replace('.png', '.error.txt'), REASON);
  assert.equal(states().every((state) => state === 'failed'), true);
  store.undo();
  assert.deepEqual([states().every((state) => state === 'cancelled'), settled()], [true, 'picked']);
});

test('two references taken off a style come back one by one, and only then the last step of the board', async () => {
  const { store } = await open(world([{ slug: 'a', items: [item('i1')], board: { styleId: 'mem' } }], [{ ...style('mem'), refs: ['a.png', 'b.png', 'c.png'] }]));
  const refs = () => store.get().project!.styles[0]!.refs;
  store.editItem('i1', { name: 'Gấu' });
  await store.removeRef('mem', 'a.png');
  await store.removeRef('mem', 'c.png');
  store.undo();
  assert.deepEqual([refs(), store.get().open!.items[0]!.name], [['b.png', 'c.png'], 'Gấu']);
  store.undo();
  assert.deepEqual([refs(), store.get().open!.items[0]!.name], [['a.png', 'b.png', 'c.png'], 'Gấu']);
  store.undo();
  assert.equal(store.get().open!.items[0]!.name, 'Món i1');
});

test('waited for again: nothing says any more that it was given up', async () => {
  const { store, texts } = await after();
  await store.makeRequest({ kind: 'again', pictures: ['v1'], wish: 'cán gỗ', together: false });
  const told = () => texts().some((text) => text.startsWith('Đã bỏ chờ'));
  store.undo();
  assert.equal(told(), true);
  store.redo();
  assert.equal(told(), false);
});
