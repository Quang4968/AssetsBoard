import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { AppState } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { bring, browser, item, open, request, settle, shot, style, variant, world } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });
const pass = async (ms: number) => { mock.timers.tick(ms); await settle(); };
const three = () => world([{ slug: 'a', items: [item('i1'), item('i2'), item('i3')] }]);
const fail = (status: number, message: string) => () => { throw new ApiError(status, message); };

test('an edit is saved 400 ms after the last one, and only the file that changed', async () => {
  const { disk, store } = await open(three());
  store.editItem('i2', { name: 'A' });
  await pass(300);
  store.editItem('i2', { name: 'AB' });
  await pass(399);
  assert.deepEqual(disk.log, []);
  await pass(1);
  assert.deepEqual(disk.log, ['saveItems i2']);
  assert.equal(disk.boards.get('a')!.items.get('i2')!.name, 'AB');
  await pass(60_000);
  assert.equal(disk.log.length, 1);
});

test('one save at a time: what is typed meanwhile waits for its own pause', async () => {
  const { disk, store } = await open(three());
  let answer = () => {};
  disk.before = () => new Promise<void>((done) => { answer = done; });
  store.editItem('i1', { name: 'one' });
  await pass(400);
  store.editItem('i2', { name: 'two' });
  await pass(400);
  assert.deepEqual(disk.log, ['saveItems i1']);
  answer();
  await settle();
  assert.deepEqual(disk.log, ['saveItems i1']);
  await pass(400);
  assert.deepEqual(disk.log, ['saveItems i1', 'saveItems i2']);
  answer();
  await settle();
  assert.deepEqual([...disk.boards.get('a')!.items.values()].map(({ name }) => name), ['one', 'two', 'Món i3']);
});

test('adding, moving and removing rows writes the files of those rows and no other', async () => {
  const { disk, store } = await open(three());
  store.addItems([{ code: '9', name: 'Mới', note: '', wanted: 1, size: null, start: 1 }]);
  store.moveItem('i3', 0);
  store.removeItems(['i1']);
  const shown = store.get().open!.items.map(({ id }) => id);
  assert.deepEqual(shown.slice(0, 2), ['i3', 'i2']);
  await store.flush();
  assert.deepEqual(disk.log, [`saveItems i3,${shown[2]}`, 'deleteItems i1']);
  assert.deepEqual((await disk.api().loadBoard('a')).items.map(({ id }) => id), shown);
  store.undo();
  await store.flush();
  assert.deepEqual(disk.log.slice(3), ['saveItems i1']);
});

test('the places go last, so whoever reads them finds the pictures they are about', async () => {
  const requests = [request('R001', [shot('R001-s01', ['i1'])])];
  const { disk, store } = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1')] }), item('i2')], requests }], [style('mem')]));
  store.place({ v1: [900, 900] });
  store.stopRequest('R001');
  store.removeItems(['i2']);
  store.renameBoard('Mới');
  store.editItem('i1', { name: 'Gấu' });
  store.editStyle('mem', { rules: 'warm' });
  await pass(400);
  assert.deepEqual(disk.log, ['saveStyle mem', 'saveItems i1', 'saveBoard a', 'deleteItems i2', 'saveRequest R001', 'saveLayout a']);
  // One that cannot be written holds up nothing else, and the person is told.
  disk.before = (call) => { if (call.startsWith('saveLayout')) throw new ApiError(400, 'Dữ liệu gửi lên bị hỏng.'); };
  store.place({ v1: [0, 0] });
  store.editItem('i1', { name: 'Gấu bông' });
  await store.flush();
  assert.equal(disk.boards.get('a')!.items.get('i1')!.name, 'Gấu bông');
  assert.match(store.get().notices.map(({ text }) => text).join(), /^Có thay đổi chưa lưu được, những thay đổi khác vẫn lưu\. Dữ liệu gửi lên bị hỏng\./);
  disk.before = () => undefined;
  await pass(1000);
  assert.deepEqual(disk.boards.get('a')!.layout.places.v1, [0, 0]);
});

test('removed and brought back before the save: the file is only written again', async () => {
  const { disk, store } = await open(three());
  store.removeItems(['i2']);
  store.undo();
  await store.flush();
  assert.equal(disk.log.some((call) => call.startsWith('deleteItems')), false);
  assert.deepEqual([...disk.boards.get('a')!.items.keys()].sort(), ['i1', 'i2', 'i3']);
});

test('a failed save is tried again after 1, 2, 5, 10 and 10 s, with one notice that goes when it works', async () => {
  const { disk, store, frame, texts } = await open(three());
  disk.before = fail(0, 'Không kết nối được.');
  store.editItem('i1', { name: 'A' });
  await pass(400);
  assert.equal(disk.log.length, 1);
  const [said] = texts();
  assert.match(said!, /^Chưa lưu được các thay đổi\. .*đang tự thử lại\.$/);
  let calls = 1;
  for (const wait of [1000, 2000, 5000, 10_000, 10_000]) {
    await pass(wait - 1);
    assert.equal(disk.log.length, calls, `before ${wait}`);
    await pass(1);
    assert.equal(disk.log.length, ++calls, `after ${wait}`);
    assert.deepEqual(texts(), [said]);
  }
  // An edit in between goes along with the next try and does not start one of its own.
  store.editItem('i2', { name: 'B' });
  await pass(5000);
  assert.equal(disk.log.length, calls);
  disk.before = () => undefined;
  await pass(5000);
  assert.ok(disk.log.includes('saveItems i1,i2'));
  assert.deepEqual(texts(), ['Đã lưu lại được mọi thay đổi.']);
  assert.deepEqual(frame.posted.flatMap((message) => (message.type === 'dirty' ? [message.dirty] : [])), [true, false]);
});

test('flush saves at once, and rejects with the sentence of the notice when that fails', async () => {
  const { disk, store, texts } = await open(three());
  store.editItem('i1', { name: 'A' });
  await store.flush();
  assert.deepEqual(disk.log, ['saveItems i1']);
  disk.before = fail(500, 'Ổ đĩa đã đầy.');
  store.editItem('i1', { name: 'B' });
  const error = await store.flush().then(() => null, (problem: Error) => problem);
  assert.ok(error instanceof ApiError && error.message.includes('Ổ đĩa đã đầy.'));
  assert.deepEqual(texts(), [error.message]);
  disk.before = () => undefined;
  await store.flush();
  assert.equal(disk.boards.get('a')!.items.get('i1')!.name, 'B');
});

test('a server that was started anew does not know the page: the notice says to close it', async () => {
  const { disk, store, texts } = await open(three());
  const forgotten = 'Asset Board không nhận ra cửa sổ này nữa. Hãy đóng Asset Board rồi mở lại.';
  disk.before = fail(0, 'Không kết nối được.');
  store.editItem('i1', { name: 'A' });
  await pass(400);
  assert.match(texts().join(), /^Chưa lưu được các thay đổi\. Không kết nối được với Asset Board\. Đừng đóng Asset Board, nó đang tự thử lại/);
  disk.before = fail(401, forgotten);
  await pass(1000);
  assert.deepEqual(texts(), [`Chưa lưu được các thay đổi. ${forgotten}`]);
  store.dismiss(store.get().notices[0]!.id);
  await pass(2000);
  assert.deepEqual(texts(), []);
});

test('a style is written before the board that uses it, under an id that nobody else has', async () => {
  const { disk, store } = await open(world([{ slug: 'a', items: [item('i1')] }], [style('cu')]));
  await store.createStyle('Mềm, bo tròn');
  const { styleId } = store.get().open!.board;
  assert.match(styleId!, /^mem-bo-tron-[a-z]{4}$/);
  assert.deepEqual(disk.log, [`saveStyle ${styleId}`, 'saveBoard a']);
  await pass(400);
  store.editStyle(styleId!, { rules: 'warm' });
  store.editStyle(styleId!, { rules: 'warm light' });
  const { styles } = store.get().project!;
  store.editStyle(styleId!, { rules: 'warm light' });
  store.editStyle('khong-co', { rules: 'x' });
  assert.equal(store.get().project!.styles, styles, 'nothing to change, or no such style');
  await pass(400);
  assert.deepEqual(disk.log.slice(2), [`saveStyle ${styleId}`]);
  assert.equal(disk.styles.get(styleId!)!.rules, 'warm light');
  await store.createStyle('Một cái tên rất dài để xem mã của nó có vừa giới hạn hay không');
  assert.ok(disk.styles.has(store.get().open!.board.styleId!), 'the file takes no id of more than 40 signs');
});

test('a page that goes out of sight sends everything at once, without waiting for answers', async () => {
  const { see } = browser();
  const requests = [request('R001', [shot('R001-s01', ['i1'])]), request('R002', [shot('R002-s01', ['i2'])])];
  const { disk, store } = await open(world([{ slug: 'a', items: [item('i1'), item('i2')], requests }]));
  const answers: (() => void)[] = [];
  disk.before = (call) => (call.startsWith('save') ? new Promise<void>((done) => { answers.push(done); }) : undefined);
  await bring(disk, 'R001-s01.png', 'x');
  disk.log.length = 0;
  store.renameBoard('Tên mới');
  store.stopRequest('R002');
  see('visible');
  assert.equal(disk.log.length, 0);
  see('hidden');
  see('hidden');
  // One request stays behind: it calls a picture finished, and must not be on the disk before the item that holds this picture.
  assert.deepEqual(disk.log, ['saveItems i1', 'saveBoard a', 'saveRequest R002']);
  disk.before = () => undefined;
  for (const answer of answers.splice(0)) answer();
  await settle();
  assert.ok(disk.log.includes('saveRequest R001'));
  await pass(400);
  const { items, requests: saved, board, inbox } = disk.boards.get('a')!;
  assert.deepEqual([...saved.values()].map((one) => one.request.shots[0]!.state), ['done', 'cancelled']);
  assert.deepEqual([items.get('i1')!.variants.length, board.name, inbox.size], [1, 'Tên mới', 0]);
});

test('what a page that goes out of sight could not save is not lost: it is joined and tried again', async () => {
  const { see } = browser();
  const { disk, store, texts, row } = await open(three());
  const { items } = disk.boards.get('a')!;
  store.editItem('i1', { name: 'Của tôi' });
  store.editItem('i2', { name: 'Cũng của tôi' });
  items.set('i1', { ...items.get('i1')!, note: 'Của bạn' });
  see('hidden');
  await settle();
  assert.deepEqual([items.get('i1')!.name, items.get('i2')!.name], ['Món i1', 'Cũng của tôi']);
  await pass(400);
  assert.deepEqual([items.get('i1')!.name, items.get('i1')!.note, row('i1')!.note], ['Của tôi', 'Của bạn', 'Của bạn']);
  assert.deepEqual(texts(), []);
});

test('closing the page is asked about while something is unsaved, and only then', async () => {
  const { leave, close, see } = browser();
  const { disk, store } = await open(three());
  assert.equal(leave(), false);
  store.editItem('i1', { name: 'A' });
  assert.equal(leave(), true);
  // Whoever thinks about the answer finds it saved.
  await settle();
  assert.deepEqual([disk.boards.get('a')!.items.get('i1')!.name, leave()], ['A', false]);
  disk.before = fail(0, 'Không kết nối được.');
  store.editItem('i1', { name: 'B' });
  await pass(400);
  assert.equal(leave(), true);
  // Closed all the same: a last try, for the server may be there again.
  disk.before = () => undefined;
  store.editItem('i1', { name: 'C' });
  close();
  await settle();
  assert.equal(disk.boards.get('a')!.items.get('i1')!.name, 'C');
  store.editItem('i1', { name: 'D' });
  store.stop();
  disk.log.length = 0;
  see('hidden');
  close();
  await pass(60_000);
  assert.deepEqual([leave(), disk.log], [false, []]);
});

test('screens hear once per microtask, and what did not change keeps its identity', async () => {
  const { store } = await open(three());
  const seen: AppState[] = [];
  store.subscribe((state) => seen.push(state));
  const before = store.get();
  store.editItem('i1', { name: 'A' });
  store.editItem('i2', { name: 'B' });
  store.setView({ search: 'x' });
  assert.equal(seen.length, 0);
  await Promise.resolve();
  assert.equal(seen.length, 1);
  const after = store.get();
  assert.equal(seen[0], after);
  assert.equal(before.open!.items[0]!.name, 'Món i1');
  assert.equal(after.open!.items[2], before.open!.items[2]);
  assert.equal(after.open!.board, before.open!.board);
  assert.notEqual(after.open!.items[0], before.open!.items[0]);
  store.editItem('i1', { name: 'C' });
  assert.equal(store.get().view, after.view);
  await Promise.resolve();
  const { length } = seen;
  store.redo();
  await Promise.resolve();
  assert.equal(seen.length, length, 'there was nothing to redo, so there is no news');
});
