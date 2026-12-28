/** What whoever makes this app hears of the page: what the person decided and what went wrong, each once, and only what this person did. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pictureId } from '../../../src/core/request.ts';
import type { Report } from '../../../src/shared/types.ts';
import { ApiError, NeverMind } from '../../../src/web/app/api.ts';
import { listening } from '../../../src/web/app/telling.ts';
import { bring, browser, item, NOW, outside, page, painter, request, settle, shot, style, variant, world, type World } from './fake.ts';

const LATER = '2026-12-23T09:01:30.000Z';
/** The picture that ChatGPT drew. */
const DRAWN = pictureId({ createdAt: NOW }, { file: 'R001-s01.png' }, 0);
const board = (): World => {
  const made = { requestId: 'R001' };
  const disk = world([{
    slug: 'a', name: 'Đồ chơi', board: { styleId: 'mem' },
    items: [item('i1', { name: 'Gấu bông', note: 'nâu', variants: [variant(DRAWN, made), variant('v2')] }), item('i2', { name: 'Voi', variants: [variant('v3')] })],
    requests: [request('R001', [shot('R001-s01', ['i1'], { state: 'done' })], { styleId: 'mem', by: 'chatgpt', format: 3 })],
  }], [style('mem', { name: 'Mềm' }), style('phang', { name: 'Phẳng' })]);
  disk.reports = { machine: 'KQZTB', isOn: true };
  return disk;
};
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

async function heard(disk: World) {
  const one = page(disk);
  const rows: Report[] = [];
  let bug = (_error: unknown) => {};
  const store = listening(one.store, async (list) => { rows.push(...list); }, { onBug(on) { bug = on; } }, () => LATER, { soon: 1, typed: 30, sentence: 10 });
  await store.start();
  await settle();
  await wait(5);
  rows.length = 0;
  /** Everything told since the last time. */
  const told = async (ms = 5) => { await settle(); await wait(ms); return rows.splice(0); };
  return { ...one, store, told, bug: (error: unknown) => bug(error) };
}
/** Nothing of the ChatGPT account but how it is. */
test('how ChatGPT can be reached is told, and nothing of whose it is or what it costs them', async () => {
  const disk = board();
  disk.painter = painter({ state: 'spent' });
  const { store, told } = await heard(disk);
  disk.painter = painter({ company: 'Tidy' });
  disk.emit({ type: 'painter', painter: disk.painter });
  const [row] = await told();
  assert.deepEqual([row!.what, row!.more, store.get().painter!.plan], ['Nối với ChatGPT', 'nối được', 'plus']);
  assert.doesNotMatch(JSON.stringify(row), /plus|Tidy|lan@/);
});

const short = (rows: Report[]) => rows.map(({ what, item: name }) => (name ? `${what}: ${name}` : what));

test('who settles on a picture or turns it down is heard, with what it was asked for with and how long that took', async () => {
  const { store, told } = await heard(board());
  store.togglePick([DRAWN]);
  const [row, ...others] = await told();
  assert.deepEqual(others, []);
  assert.deepEqual(row, {
    kind: 'decision', at: LATER, what: 'Chốt ảnh', board: 'Đồ chơi', item: 'Gấu bông', code: 'i1', style: 'Mềm', artist: 'ChatGPT', words: 'Gấu bông, nâu', count: 1, after: 90, more: 'ảnh 1 trong 2',
  });
  store.togglePick(['v2']);
  assert.deepEqual(short(await told()), ['Bỏ chốt: Gấu bông', 'Chốt ảnh: Gấu bông'], 'one takes the place of the other');
  store.undo();
  assert.deepEqual((await told()).map(({ what, more }) => [what, more!.endsWith('hoàn tác')]), [['Chốt ảnh', true], ['Bỏ chốt', true]]);
  store.toggleReject(['v3']);
  store.toggleReject(['v3']);
  store.movePictures(['v3'], 'i1');
  assert.deepEqual(short(await told()), ['Loại ảnh: Voi', 'Lấy lại ảnh đã loại: Voi', 'Chuyển ảnh sang món khác: Gấu bông']);
});

test('letters typed one after the other are one row, and it comes before what the person does next', async () => {
  const { store, told } = await heard(board());
  for (const name of ['V', 'Vo', 'Voi ', 'Voi con']) store.editItem('i2', { name });
  store.togglePick(['v3']);
  const [edited, picked] = await told();
  assert.deepEqual([edited!.what, edited!.more, picked!.what, picked!.item], ['Sửa món', 'tên: Voi → Voi con', 'Chốt ảnh', 'Voi con']);
  store.editStyle('mem', { rules: 'so' });
  store.editStyle('mem', { rules: 'soft, warm' });
  assert.deepEqual(await told(0), []);
  assert.deepEqual((await told(60)).map(({ what, style: name, words }) => [what, name, words]), [['Sửa phong cách', 'Mềm', 'soft, warm']]);
  store.setBoard({ styleId: 'phang' });
  assert.deepEqual((await told(60)).map(({ what, style: name, more }) => [what, name, more]), [['Đổi phong cách', 'Phẳng', 'trước đó: Mềm']]);
});

test('a request, the pictures that come of it and those that are refused are told, the refusal once', async () => {
  const disk = board();
  disk.painter = painter();
  const { store, told } = await heard(disk);
  await store.makeRequest({ kind: 'new', text: 'rồng con phun lửa', versions: 2 });
  const [asked] = await told();
  assert.deepEqual([asked!.what, asked!.item, asked!.words, asked!.count, asked!.artist, asked!.more], ['Nhờ vẽ', 'Rồng con phun lửa', 'rồng con phun lửa', 2, 'ChatGPT', 'món mới, 2 lượt vẽ']);
  const [first, second] = store.get().open!.requests.at(-1)!.shots;
  await bring(disk, first!.file, 'x');
  const came = (await told()).filter(({ what }) => what === 'Ảnh về');
  assert.deepEqual(came.map(({ count, words }) => [count, words]), [[1, 'rồng con phun lửa']]);
  assert.match(came[0]!.once!, new RegExp(`${first!.file} done`), 'another window that sees it says the same');
  await bring(disk, second!.file.replace('.png', '.error.txt'), 'ChatGPT từ chối vẽ.');
  assert.deepEqual((await told()).map(({ kind, what, shown, words }) => [kind, what, shown, words]), [['error', 'Vẽ ảnh', 'ChatGPT từ chối vẽ.', 'rồng con phun lửa']]);
  store.stopRequest(store.get().open!.requests.at(-1)!.id);
  assert.deepEqual((await told()).map(({ what, count }) => [what, count]), [['Bỏ chờ ảnh', 1]]);
});

test('how long a picture took is told by its file, also when the board was closed as it came', async () => {
  const disk = board();
  disk.boards.set('b', world([{ slug: 'b' }]).boards.get('b')!);
  const { store, told } = await heard(disk);
  await store.makeRequest({ kind: 'items', items: ['i2'], versions: 1 });
  const { file } = store.get().open!.requests.at(-1)!.shots[0]!;
  await store.openBoard('b');
  disk.drop('a', file, 'x');
  const lying = disk.boards.get('a')!.inbox.get(file)!;
  lying.modified = Date.parse(NOW) + 42_000;
  await told();
  await store.openBoard('a');
  await settle();
  const [came] = (await told()).filter(({ what }) => what === 'Ảnh về');
  assert.equal(came!.after, 42);
});

test('what a person made or brought is told as often as it is there, and never when nothing came of it', async () => {
  const disk = board();
  const { store, told } = await heard(disk);
  const file = (name: string, content = 'x') => new File([content], name, { type: 'image/png' });
  await store.dropPictures('i2', [file('a.png'), file('b.png', 'broken')]);
  assert.deepEqual((await told()).map(({ kind, what, count }) => [kind, what, count]), [['error', 'Thông báo', undefined], ['decision', 'Thêm ảnh có sẵn', 1]]);
  store.undo();
  store.redo();
  assert.deepEqual((await told()).map(({ what, item: name, more }) => [what, name, more!.split(', ').at(-1)]), [['Bỏ ảnh vừa thêm', 'Voi', 'hoàn tác'], ['Đưa ảnh vừa bỏ trở lại', 'Voi', 'làm lại']]);
  await store.dropPictures('i2', [file('c.png', 'broken')]);
  assert.deepEqual((await told()).map(({ what }) => what), ['Thông báo']);
  await store.addRefs('mem', [file('m.png')]);
  assert.deepEqual((await told()).map(({ what, style: name, count }) => [what, name, count]), [['Thêm ảnh mẫu', 'Mềm', 1]]);
  // Taken back while it was still being written: nobody asked for anything.
  const asking = store.makeRequest({ kind: 'items', items: ['i2'] });
  store.undo();
  await asking;
  assert.deepEqual((await told()).filter(({ what }) => what === 'Nhờ vẽ'), []);
});

test('in a window that may only look nothing is told as done', async () => {
  const disk = board();
  disk.writer = false;
  const { store, told } = await heard(disk);
  await store.dropPictures('i2', [new File(['x'], 'a.png', { type: 'image/png' })]);
  await store.addRefs('mem', [new File(['x'], 'm.png', { type: 'image/png' })]);
  store.togglePick(['v2']);
  assert.deepEqual((await told()).filter(({ kind }) => kind === 'decision'), []);
});

test('a step on a whole board does not hold the page up, and costs nothing while nobody has agreed', async () => {
  const items = Array.from({ length: 500 }, (_, n) => item(`i${n}`, { name: `Món ${n}`, variants: Array.from({ length: 4 }, (_, k) => variant(`v${n}-${k}`)) }));
  const disk = world([{ slug: 'a', name: 'Lớn', items }]);
  disk.reports = { machine: 'KQZTB', isOn: true };
  const { store, told } = await heard(disk);
  const ids = items.flatMap(({ variants }) => variants.map(({ id }) => id));
  const plain = page(world([{ slug: 'a', name: 'Lớn', items }]));
  await plain.store.start();
  await settle();
  const time = (run: () => void) => { const start = performance.now(); run(); return performance.now() - start; };
  const [own, whole] = [time(() => plain.store.toggleReject(ids)), time(() => store.toggleReject(ids))];
  assert.ok(whole < own + 150, `${Math.round(whole)} ms instead of ${Math.round(own)} ms`);
  assert.equal((await told()).length, 2000);
});

test('whoever closes the window that asks who shall draw has decided something, and nothing went wrong', async () => {
  const disk = board();
  disk.painter = painter({ state: 'out' });
  const { store, told } = await heard(disk);
  await assert.rejects(store.makeRequest({ kind: 'new', text: 'rồng' }, () => Promise.reject(new NeverMind())), NeverMind);
  assert.deepEqual((await told()).map(({ kind, what }) => [kind, what]), [['decision', 'Đóng cửa sổ hỏi ChatGPT']]);
});

test('an error is one row: the sentence the person saw, what was behind it, and what they did last', async () => {
  const disk = board();
  const { store, told, bug } = await heard(disk);
  store.togglePick(['v2']);
  await told();
  // The card shows the sentence in its own place, others put it into a notice.
  await store.runExport(() => {}).then(() => assert.fail('it wrote'), (error: Error) => store.notify('error', error.message));
  const [row, ...others] = await told();
  assert.deepEqual([others.length, row!.kind, row!.what, row!.doing], [0, 'error', 'Xuất ảnh', 'Xuất ảnh']);
  assert.match(row!.shown!, /^Chưa xuất xong.*Không kết nối được/);
  assert.match(row!.cause!, /^ApiError: Không kết nối[^]*\n← TypeError: /, 'the whole way down');
  bug(new TypeError('x is undefined'));
  store.notify('error', 'Asset Board gặp lỗi ngoài dự kiến.');
  const [both, ...more] = await told(40);
  assert.deepEqual([more.length, both!.shown, both!.cause!.split('\n')[0]], [0, 'Asset Board gặp lỗi ngoài dự kiến.', 'TypeError: x is undefined']);
  // The notice comes first, and only the call that failed knows what was behind it.
  store.notify('error', 'Chưa lưu được.');
  disk.before = (call) => { if (call.startsWith('createBoard')) throw new ApiError(500, 'Chưa lưu được.', new Error('EACCES')); };
  await assert.rejects(store.createBoard('Mới'));
  const [one, ...none] = await told(40);
  assert.deepEqual([none.length, one!.what, one!.shown, one!.cause!.split('\n')[0]], [0, 'Tạo board', 'Chưa lưu được.', 'Error: EACCES']);
  bug(new TypeError('a is undefined'));
  bug(new TypeError('b is undefined'));
  assert.deepEqual((await told(40)).map(({ what, cause }) => [what, cause!.split('\n')[0]]), [['Trang', 'TypeError: a is undefined'], ['Trang', 'TypeError: b is undefined']]);
});

test('what somebody else did, and what is done before the person has agreed, is not told', async () => {
  const disk = board();
  const { store, told } = await heard(disk);
  await outside(disk, () => { const { items } = disk.boards.get('a')!; items.set('i2', { ...items.get('i2')!, variants: [variant('v3', { state: 'picked', slot: 1 })] }); });
  assert.equal(store.get().open!.items[1]!.variants[0]!.state, 'picked');
  assert.deepEqual(await told(), []);
  await store.agree(false);
  store.togglePick(['v2']);
  assert.deepEqual(await told(), []);
  await store.agree(true);
  store.toggleReject(['v2']);
  assert.deepEqual(short(await told()), ['Loại ảnh: Gấu bông']);
});

test('what was done right before the page closes is handed over all the same', async () => {
  const frame = browser();
  const disk = board();
  const one = page(disk);
  const rows: Report[] = [];
  const store = listening(one.store, async (list) => { rows.push(...list); }, { onBug() {} }, () => LATER, { soon: 60_000, typed: 60_000, sentence: 10 });
  await store.start();
  await settle();
  store.togglePick(['v2']);
  store.editItem('i2', { note: 'xám' });
  frame.close();
  assert.deepEqual(rows.map(({ what }) => what), ['Mở app', 'Chốt ảnh', 'Sửa món']);
});
