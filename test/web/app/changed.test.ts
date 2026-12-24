/** Files that somebody else changes meanwhile, in another window or with Git, calls that the server refuses, and answers that get lost. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { Item } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { bring, browser, item, open, outside, request, settle, shot, variant, world, type World } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });
const pass = async (ms: number) => { mock.timers.tick(ms); await settle(); };

const picked = (id: string) => variant(id, { state: 'picked', slot: 1 });
const project = () => world([
  {
    slug: 'a', items: ['i1', 'i2', 'i3'].map((id) => item(id, { variants: [variant(`v${id}`)] })),
    requests: [request('R001', [shot('R001-s01', ['i1', 'i2'])])],
  },
  { slug: 'b' },
]);
const rows = (disk: World) => disk.boards.get('a')!.items;
const change = (disk: World, id: string, patch: Partial<Item>) => { rows(disk).set(id, { ...rows(disk).get(id)!, ...patch }); };
/** Calls about files, without the looks into the inbox. */
const calls = (disk: World) => disk.log.filter((call) => call !== 'inbox');
type Page = Awaited<ReturnType<typeof open>>;
const said = ({ store }: Page) => store.get().notices.map(({ kind, text }) => `${kind}: ${text}`);
const silent = () => { throw new ApiError(0, 'Không kết nối được.'); };

test('a file that changed a moment ago is not written over, even when nobody has told the page yet', async () => {
  const at = await open(project());
  const { disk, store, row } = at;
  change(disk, 'i1', { note: 'Của bạn', variants: [picked('vi1')] });
  disk.boards.get('a')!.board = { ...disk.boards.get('a')!.board, name: 'Tên của bạn' };
  store.editItem('i1', { name: 'Của tôi' });
  store.editItem('i2', { name: 'Cũng của tôi' });
  store.setBoard({ variants: 7 });
  await store.flush();
  const { name, note, variants } = rows(disk).get('i1')!;
  assert.deepEqual([name, note, variants[0]!.state, rows(disk).get('i2')!.name], ['Của tôi', 'Của bạn', 'picked', 'Cũng của tôi']);
  const { board } = disk.boards.get('a')!;
  assert.deepEqual([board.name, board.variants], ['Tên của bạn', 7]);
  assert.deepEqual([row('i1'), store.get().open!.board, said(at)], [rows(disk).get('i1'), board, []]);
});

test('a lock set while the other window takes in a picture of the same row stays', async () => {
  const { disk, store, row } = await open(project());
  let answer = () => {};
  disk.before = (call) => (call.startsWith('putPicture thumbs') ? new Promise<void>((done) => { answer = done; }) : undefined);
  await bring(disk, 'R001-s01.png', 'x.');
  // The other window was faster with the picture, and its person locked another one.
  change(disk, 'i1', { variants: [picked('vi1')] });
  store.toggleReject(['vi2']);
  answer();
  await store.flush();
  assert.deepEqual([rows(disk).get('i1')!.variants.map(({ state }) => state), rows(disk).get('i2')!.variants[0]!.state], [['picked', 'new'], 'rejected']);
  assert.deepEqual([row('i1'), row('i2')], [rows(disk).get('i1'), rows(disk).get('i2')]);
});

test('news of two boards at once: the open one is read again, once', async () => {
  const { disk, row } = await open(project());
  change(disk, 'i1', { note: 'Của bạn' });
  disk.emit({ type: 'changed', slug: 'a' });
  disk.emit({ type: 'changed', slug: 'b' });
  await settle();
  assert.deepEqual([calls(disk), row('i1')!.note], [['project', 'loadBoard a'], 'Của bạn']);
});

test('somebody else may set back what was written here: that is a change like any other', async () => {
  const { disk, store, row } = await open(project());
  for (const name of ['A', 'B']) { store.editItem('i1', { name }); await store.flush(); }
  await outside(disk, () => { change(disk, 'i1', { name: 'A' }); });
  assert.deepEqual([row('i1')!.name, rows(disk).get('i1')!.name], ['A', 'A']);
});

test('nothing is read while a page that went out of sight is still writing: that could be older than what it writes', async () => {
  const { see } = browser();
  const { disk, store, row } = await open(project());
  let answer = () => {};
  disk.before = (call) => (call.startsWith('saveItems') ? new Promise<void>((done) => { answer = done; }) : undefined);
  store.editItem('i1', { name: 'Của tôi' });
  see('hidden');
  see('visible');
  await outside(disk, () => { change(disk, 'i2', { note: 'Của bạn' }); });
  assert.deepEqual(calls(disk), ['saveItems i1']);
  answer();
  await settle();
  assert.deepEqual([row('i1')!.name, row('i2')!.note, rows(disk).get('i1')!.name], ['Của tôi', 'Của bạn', 'Của tôi']);
  // Nor does what was read while it wrote count.
  disk.before = () => undefined;
  disk.after = (call) => (call === 'loadBoard a' ? new Promise<void>((done) => { answer = done; }) : undefined);
  await outside(disk, () => {});
  store.editItem('i1', { name: 'Mới hơn' });
  see('hidden');
  await settle();
  disk.after = () => undefined;
  answer();
  await settle();
  assert.deepEqual([row('i1')!.name, rows(disk).get('i1')!.name, calls(disk).filter((call) => call === 'loadBoard a').length], ['Mới hơn', 'Mới hơn', 3]);
});

test('another window has the pen for a while: what is unsaved here waits, and is joined with what it did', async () => {
  const at = await open(project());
  const { disk, store, row } = at;
  store.editItem('i1', { name: 'Của tôi' });
  disk.writer = false;
  disk.emit({ type: 'writer', writer: false });
  await pass(400);
  assert.deepEqual(calls(disk), []);
  assert.match(said(at).join(), /^error: Chưa lưu được các thay đổi\. Asset Board khác đang mở project này/);
  change(disk, 'i1', { note: 'Của bạn' });
  change(disk, 'i2', { note: 'Của bạn' });
  disk.writer = true;
  disk.emit({ type: 'writer', writer: true });
  await settle();
  assert.deepEqual([row('i1')!.name, row('i1')!.note, row('i2')!.note, rows(disk).get('i1')!.name], ['Của tôi', 'Của bạn', 'Của bạn', 'Của tôi']);
  assert.deepEqual(said(at), ['done: Đã lưu lại được mọi thay đổi.']);
  change(disk, 'i3', { note: 'Sau đó' });
  disk.emit({ type: 'writer', writer: true });
  await settle();
  assert.equal(row('i3')!.note, 'Sau đó', 'also when nothing here is unsaved');
});

test('a thing the server refuses for a reason of its own is found among the others and tried again now and then', async () => {
  const at = await open(project());
  const { disk, store } = at;
  disk.before = (call) => { if (/^saveItems .*i2/.test(call)) throw new ApiError(400, 'Dữ liệu của món này bị hỏng.'); };
  for (const id of ['i1', 'i2', 'i3']) store.editItem(id, { name: `${id} mới` });
  await store.flush();
  assert.deepEqual([...rows(disk).values()].map(({ name }) => name), ['i1 mới', 'Món i2', 'i3 mới']);
  disk.log.length = 0;
  for (const wait of [1000, 2000, 5000, 10_000]) await pass(wait);
  assert.deepEqual(calls(disk), Array(4).fill('saveItems i2'));
  assert.equal(said(at).length, 1);
  disk.before = () => undefined;
  await pass(10_000);
  assert.deepEqual([rows(disk).get('i2')!.name, said(at)], ['i2 mới', ['done: Đã lưu lại được mọi thay đổi.']]);
});

test('the connection comes back: first the files are read, then what was done meanwhile is saved', async () => {
  const at = await open(project());
  const { disk, store, row } = at;
  disk.before = silent;
  store.editItem('i1', { name: 'Của tôi' });
  for (const wait of [400, 1000, 2000]) await pass(wait);
  change(disk, 'i1', { note: 'Của bạn' });
  disk.before = () => undefined;
  disk.log.length = 0;
  disk.emit({ type: 'hello', writer: true });
  await settle();
  assert.deepEqual(calls(disk), ['project', 'loadBoard a', 'saveItems i1']);
  assert.deepEqual([row('i1')!.name, row('i1')!.note, said(at)], ['Của tôi', 'Của bạn', ['done: Đã lưu lại được mọi thay đổi.']]);
  // The next trouble begins with short waits again.
  disk.before = silent;
  store.editItem('i1', { name: 'Lại mất' });
  await pass(400);
  disk.log.length = 0;
  await pass(1000);
  assert.equal(disk.log.length, 1);
});

test('what was written although the answer got lost is no change by somebody else: taken back here it stays taken back', async () => {
  const { disk, store, row } = await open(project());
  const lose = () => { disk.after = (call) => { if (/^(save|delete)Items/.test(call)) silent(); }; };
  const greet = async () => { disk.after = () => undefined; disk.emit({ type: 'hello', writer: true }); await settle(); };
  lose();
  store.togglePick(['vi1']);
  await pass(400);
  assert.equal(rows(disk).get('i1')!.variants[0]!.state, 'picked');
  store.togglePick(['vi1']);
  await greet();
  assert.deepEqual([row('i1')!.variants[0]!.state, rows(disk).get('i1')!.variants[0]!.state], ['new', 'new']);

  // Twice without an answer: the first arrived, the second, which takes it back, did not.
  lose();
  store.togglePick(['vi1']);
  await pass(400);
  store.togglePick(['vi1']);
  store.editItem('i1', { note: 'Khác' });
  disk.after = () => undefined;
  disk.before = silent;
  await pass(1000);
  disk.before = () => undefined;
  await greet();
  assert.deepEqual([rows(disk).get('i1')!.variants[0]!.state, rows(disk).get('i1')!.note, row('i1')!.variants[0]!.state], ['new', 'Khác', 'new']);

  // The same with a new row that the other window goes on with, and with one that was removed and brought back.
  lose();
  store.addItems([{ code: '', name: 'Mới', note: '', wanted: 1, size: null, start: 1 }]);
  const { id } = store.get().open!.items.at(-1)!;
  await pass(10_000);
  store.editItem(id, { name: 'Tên khác' });
  change(disk, id, { note: 'Của bạn' });
  await greet();
  assert.deepEqual([rows(disk).get(id)!.name, rows(disk).get(id)!.note], ['Tên khác', 'Của bạn']);
  lose();
  store.removeItems([id]);
  await pass(10_000);
  assert.equal(rows(disk).has(id), false);
  store.undo();
  await greet();
  assert.deepEqual([row(id)?.name, rows(disk).get(id)?.name], ['Tên khác', 'Tên khác']);

  // And with one that the other window has removed since: what is shown here is on the disk as well.
  lose();
  store.editItem('i2', { name: 'Của tôi' });
  await pass(10_000);
  store.undo();
  rows(disk).delete('i2');
  await greet();
  assert.deepEqual([row('i2')?.name, rows(disk).get('i2')?.name], ['Món i2', 'Món i2']);
});

test('two versions on their way at once: the answer to the first says nothing about the second', async () => {
  const { see } = browser();
  const { disk, store, row } = await open(project());
  let answer = () => {};
  let sent = 0;
  disk.after = (call) => {
    if (!call.startsWith('saveItems')) return undefined;
    return sent++ ? silent() : new Promise<void>((done) => { answer = done; });
  };
  store.editItem('i1', { name: 'Của tôi' });
  await pass(400);
  store.togglePick(['vi1']);
  see('hidden');
  await settle();
  answer();
  await settle();
  assert.deepEqual([sent, rows(disk).get('i1')!.variants[0]!.state], [2, 'picked']);
  store.togglePick(['vi1']);
  disk.after = () => undefined;
  see('visible');
  disk.emit({ type: 'hello', writer: true });
  await settle();
  const { name, variants } = rows(disk).get('i1')!;
  assert.deepEqual([name, variants[0]!.state, row('i1')!.variants[0]!.state], ['Của tôi', 'new', 'new']);
});

test('of a call that was refused for one thing the others may be written: what is taken back meanwhile stays taken back', async () => {
  const { disk, store } = await open(project());
  change(disk, 'i1', { note: 'Của bạn' });
  store.editItem('i1', { name: 'Của tôi' });
  store.togglePick(['vi2']);
  let answer = () => {};
  disk.after = (call) => (call === 'loadBoard a' ? new Promise<void>((done) => { answer = done; }) : undefined);
  await pass(400);
  assert.deepEqual([rows(disk).get('i1')!.name, rows(disk).get('i2')!.variants[0]!.state], ['Món i1', 'picked']);
  store.undo();
  answer();
  await store.flush();
  assert.deepEqual([rows(disk).get('i1')!.name, rows(disk).get('i2')!.variants[0]!.state], ['Của tôi', 'new']);
});

test('files that cannot be read again for now: the person hears of it once, and it goes on by itself', async () => {
  const at = await open(project());
  const { disk, row } = at;
  disk.before = (call) => { if (call === 'project') throw new ApiError(500, 'Phần mềm khác đang giữ file.'); };
  await outside(disk, () => { change(disk, 'i1', { note: 'Của bạn' }); });
  await pass(1000);
  assert.deepEqual(said(at), ['error: Chưa đọc lại được các file vừa đổi. Phần mềm khác đang giữ file. Asset Board đang tự thử lại.']);
  disk.before = () => undefined;
  await pass(2000);
  assert.deepEqual([row('i1')!.note, said(at)], ['Của bạn', []]);
});
