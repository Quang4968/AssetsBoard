/** Something new in the kind of a picture, and the way back when it has become a version of another item. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { board, browser, deskOn, Thing } from './desk.ts';
import { item, request, shot, variant } from './fake.ts';

/** The pictures of a request, called as the board calls them. */
const made = (id: string, more = {}) => variant(`${id}-s01-1-mxzwjhc0`, { requestId: id, ...more });
const PART = 'Tách thành món mới';
const page = () => browser('document', Object.assign(new EventTarget(), { createElement: () => new Thing() }));

test('M chooses the pictures and opens the box for something new', async () => {
  const { act, asked, store } = await deskOn(board([item('i1', { variants: [variant('v1'), variant('v2')] })]));
  act.newLike(['v1', 'v2']);
  assert.deepEqual([asked, store.get().view.chosen], [[['open', undefined, { isNew: true }], ['reveal', ['v1', 'v2']]], ['v1', 'v2']]);
});

test('when a file is missing the box stays shut, and the person hears of it', async () => {
  const disk = board([item('i1', { variants: [variant('v1')] })]);
  disk.boards.get('a')!.missing = [{ file: 'v1.png', hasSmall: true, original: null }];
  const { act, asked, said } = await deskOn(disk);
  act.newLike(['v1']);
  assert.deepEqual([asked, said().length], [[], 1]);
  assert.match(said()[0]!, /vẽ món mới theo ảnh đó/);
});

test('a new item that could not be drawn is asked for in other words with the same examples', async () => {
  const lost = request('R001', [shot('R001-s01', ['i2'], { state: 'failed', reason: 'Bận', wish: 'kiếm lửa', named: ['v1'] })]);
  const { act, asked, store, tiles } = await deskOn(board([item('i1', { variants: [variant('v1')] }), item('i2')], [lost]));
  act.words(tiles().find(({ coming }) => coming)!.id);
  assert.deepEqual([asked.filter(([what]) => what === 'open'), store.get().view.chosen], [[['open', 'kiếm lửa', { isNew: true }]], ['v1']]);
});

test('a version that was meant as something new becomes an item of its own, in two steps that can be taken back', async () => {
  page();
  const requests = [request('R001', [shot('R001-s01', ['i1'], { state: 'done', from: 'v1', wish: 'tạo một nhân vật nam, tóc ngắn' })]), request('R002', [shot('R002-s01', ['i1'], { state: 'done', from: 'v1', wish: 'đổi nơ như @[w1]' })])];
  const [man, bow] = [made('R001'), made('R002')];
  const start = () => deskOn(board([item('i1', { name: 'Gấu', note: 'nâu', size: 224, variants: [variant('v1'), man, bow] }), item('i2', { name: 'Thỏ', variants: [variant('w1')] })], requests));
  const { act, store, words, press, said } = await start();
  const rows = () => store.get().open!.items.map(({ name, note, size, variants }) => [name, note, size, variants.map(({ id }) => id).join()]);
  const before = rows();
  act.give([man.id]);
  assert.ok(words().includes(PART));
  await press(PART);
  assert.deepEqual([rows().at(-1), rows()[0]![3], said()], [['Nhân vật nam', 'tóc ngắn', 224, man.id], `v1,${bow.id}`, ['Đã chuyển ảnh sang “Nhân vật nam”. [undo]']]);
  store.undo();
  store.undo();
  assert.deepEqual(rows(), before);
  // Words for a change say nothing about what it is.
  act.give([bow.id]);
  await press(PART);
  assert.deepEqual(rows().at(-1), ['Gấu (mới)', 'đổi nơ như Thỏ', 224, bow.id]);
});

test('several pictures go to one new item together', async () => {
  page();
  const { act, store, press } = await deskOn(board([item('i1', { name: '', variants: [variant('v1')] }), item('i2', { variants: [variant('v2')] })]));
  act.give(['v1', 'v2']);
  await press(PART);
  const last = store.get().open!.items.at(-1)!;
  assert.deepEqual([last.name, last.variants.map(({ id }) => id)], ['Món (mới)', ['v1', 'v2']]);
});
