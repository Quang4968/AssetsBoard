import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { ApiError } from '../../../src/web/app/api.ts';
import { bring, browser, host, item, open, outside, page, request, settle, shot, style, variant, world } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });

const three = () => world([{ slug: 'a', items: [item('i1'), item('i2')] }, { slug: 'b', items: [item('i3')] }, { slug: 'c' }], [style('s1')]);
type Page = ReturnType<typeof page>;
const names = ({ store }: Page) => store.get().open!.items.map(({ name }) => name);
const slugs = ({ store }: Page) => store.get().project!.boards.map(({ slug }) => slug);

test('start: the project, the board, the events, then what is in the inbox', async () => {
  const disk = world([{ slug: 'a', items: [item('i1')], requests: [request('R001', [shot('R001-s01', ['i1'])])] }]);
  disk.drop('a', 'R001-s01.png', 'x');
  const { store, frame } = page(disk);
  assert.equal(store.get().ready, false);
  await store.start();
  assert.deepEqual(disk.log.slice(0, 3), ['project', 'loadBoard a', 'inbox']);
  assert.equal(store.get().ready, true);
  assert.equal(store.get().open!.items[0]!.variants.length, 1);
  assert.deepEqual(frame.posted[0], { source: 'ikame-asset-board', type: 'ready', contract: 1 });
  assert.equal(frame.posted.some((message) => JSON.stringify(message).includes('"t"')), false);
  await settle();
  assert.deepEqual(disk.log.filter((call) => /^(project|loadBoard)/.test(call)), ['project', 'loadBoard a'], 'greeted for the first time there is nothing new');
});

test('the board to start with: the one of the host, the one opened last, the first, or none', async () => {
  const disk = three();
  assert.equal((await open(disk)).store.get().open!.slug, 'a');
  const { store } = await open(disk, { start: { board: 'b' } });
  assert.equal(store.get().open!.slug, 'b');
  await store.openBoard('c');
  assert.equal((await open(disk)).store.get().open!.slug, 'c');
  const lost = await open(disk, { start: { board: 'x' } });
  assert.equal(lost.store.get().open!.slug, 'c');
  assert.match(lost.texts()[0]!, /Không thấy board “x”/);
  const empty = await open(world());
  assert.deepEqual([empty.store.get().ready, empty.store.get().open, empty.store.get().failure], [true, null, null]);
});

test('a project that cannot be loaded is a failure, and starting again gets over it', async () => {
  const disk = three();
  disk.before = () => { throw new ApiError(0, 'Không kết nối được.'); };
  const { store, frame } = page(disk);
  await store.start();
  assert.deepEqual([store.get().ready, store.get().failure], [false, 'Không kết nối được.']);
  // The project is there, and then the server falls silent again.
  disk.before = (call) => { if (call.startsWith('loadBoard')) throw new ApiError(0, 'Không kết nối được.'); };
  await store.start();
  assert.deepEqual([store.get().ready, store.get().failure], [false, 'Không kết nối được.']);
  disk.before = () => undefined;
  disk.log.length = 0;
  await Promise.all([store.start(), store.start()]);
  assert.deepEqual([store.get().ready, store.get().failure, store.get().open!.slug], [true, null, 'a']);
  assert.equal(frame.posted.filter(({ type }) => type === 'ready').length, 1, 'the host hears it once');
  assert.equal(disk.log.filter((call) => call === 'loadBoard a').length, 1);
});

test('a board that cannot be read leads to the list of boards, also when it is the only one', async () => {
  for (const disk of [three(), world([{ slug: 'a' }])]) {
    disk.torn.add('boards/a');
    const { store, texts } = await open(disk);
    assert.deepEqual([store.get().ready, store.get().open, store.get().failure, store.get().project!.boards.length], [true, null, null, disk.boards.size]);
    assert.deepEqual(texts(), ['Board “a” đang có xung đột Git. Không có gì bị mất.']);
    // Tried again by hand it is told in the same words, so that one notice takes the place of the other.
    await assert.rejects(store.openBoard('a'), { name: 'ApiError', status: 409, message: 'Board “a” đang có xung đột Git. Không có gì bị mất.' });
    if (disk.boards.has('b')) { await store.openBoard('b'); assert.equal(store.get().open!.slug, 'b'); }
  }
});

test('changed outside while something is unsaved: joined first, then the rest is saved, and the view stays', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1')] }), item('i2'), item('i3', { variants: [variant('v3')] })] }]));
  const { disk, store } = at;
  store.setView({ filter: 'todo', chosen: ['v1', 'v3'], item: 'i1' });
  store.editItem('i1', { name: 'Của tôi' });
  const { items } = disk.boards.get('a')!;
  const [mine] = store.get().open!.items;
  await outside(disk, () => { items.set('i2', { ...items.get('i2')!, name: 'Của bạn' }); items.delete('i3'); });
  assert.deepEqual(disk.log.filter((call) => call !== 'inbox'), ['project', 'loadBoard a', 'saveItems i1']);
  assert.deepEqual(names(at), ['Của tôi', 'Của bạn']);
  assert.deepEqual([...items.values()].map(({ name }) => name), ['Của tôi', 'Của bạn']);
  assert.equal(store.get().open!.items[0], mine);
  const { filter, chosen, item: shown } = store.get().view;
  assert.deepEqual([filter, chosen, shown, store.get().canUndo], ['todo', ['v1'], 'i1', true]);
  store.undo();
  assert.deepEqual(names(at), ['Món i1', 'Của bạn']);

  await store.flush();
  await outside(disk, () => { items.set('i1', { ...items.get('i1')!, variants: [] }); });
  assert.deepEqual([store.get().view.chosen, store.get().view.item], [[], 'i1']);
  await outside(disk, () => { items.delete('i1'); });
  assert.equal(store.get().view.item, null);
});

test('read again without a difference: every object is the one from before', async () => {
  const { disk, store } = await open(three());
  const before = store.get();
  disk.emit({ type: 'changed', slug: 'a' });
  await settle();
  assert.ok(disk.log.includes('loadBoard a'));
  assert.equal(store.get().open, before.open);
  assert.equal(store.get().project, before.project);
});

test('an edit or a picture that comes while the board is read is not lost', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1'), item('i2')], requests: [request('R001', [shot('R001-s01', ['i2'])])] }]));
  const { disk, store } = at;
  const { items } = disk.boards.get('a')!;
  let answer = () => {};
  disk.after = (call) => (call === 'loadBoard a' ? new Promise<void>((done) => { answer = done; }) : undefined);
  await outside(disk, () => { items.set('i1', { ...items.get('i1')!, note: 'Của bạn' }); });
  store.editItem('i1', { name: 'Gõ lúc đang đọc' });
  await bring(disk, 'R001-s01.png', 'x');
  assert.equal(at.row('i2')!.variants.length, 1);
  assert.equal(disk.log.some((call) => call.startsWith('save')), false, 'what is written during the reading could be taken for old');
  // Only now the board arrives as it was before all that.
  answer();
  await settle();
  const all = [store.get().open!.items, [...items.values()]].map((rows) => rows.map(({ name, note, variants }) => [name, note, variants.length]));
  assert.deepEqual(all[0], [['Gõ lúc đang đọc', 'Của bạn', 0], ['Món i2', '', 1]]);
  assert.deepEqual(all[1], all[0]);
  assert.equal(disk.log.filter((call) => call === 'loadBoard a').length, 1);
});

test('another board changed: only the list is read again', async () => {
  const { disk, store } = await open(three());
  const { open: before } = store.get();
  await outside(disk, () => { disk.boards.get('b')!.board = { ...disk.boards.get('b')!.board, name: 'Tên khác' }; }, 'b');
  assert.deepEqual(disk.log.filter((call) => call !== 'inbox'), ['project']);
  assert.equal(store.get().project!.boards[1]!.name, 'Tên khác');
  assert.equal(store.get().open, before);
});

test('greeted again after a lost connection: what was not heard is read', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1')], requests: [request('R001', [shot('R001-s01', ['i1'])])] }]));
  at.disk.boards.get('a')!.items.set('i1', item('i1', { name: 'Mới', rank: 'n0' }));
  at.disk.drop('a', 'R001-s01.png', 'x');
  at.disk.emit({ type: 'hello', writer: true });
  await settle();
  assert.deepEqual([names(at), at.row('i1')!.variants.length], [['Mới'], 1]);
});

test('greeted by another program: an update was installed, and the page is loaded anew', async () => {
  const [disk, frame] = [three(), host()];
  await open(disk, { frame });
  disk.emit({ type: 'hello', writer: true, program: 'a' });
  disk.emit({ type: 'hello', writer: true, program: 'a' });
  assert.equal(frame.renewed, 0);
  disk.emit({ type: 'hello', writer: true, program: 'b' });
  assert.equal(frame.renewed, 1);
});

test('opened in the background: what changed until somebody looks is read then', async () => {
  browser().see('hidden');
  const disk = three();
  const at = page(disk);
  // Nobody greets a page that nobody sees.
  disk.greets = false;
  await at.store.start();
  disk.boards.get('a')!.items.set('i1', item('i1', { name: 'Mới', rank: 'n0' }));
  disk.emit({ type: 'hello', writer: true });
  await settle();
  assert.deepEqual(names(at), ['Mới', 'Món i2']);
});

test('the open board was removed outside: the list of the others, and nothing is written to it', async () => {
  const at = await open(three());
  const { disk, store, texts } = at;
  store.editItem('i1', { name: 'A' });
  disk.boards.delete('a');
  disk.emit({ type: 'changed', slug: 'a' });
  await settle();
  assert.deepEqual([store.get().open, slugs(at)], [null, ['b', 'c']]);
  assert.match(texts().join(), /Board “a” không còn trong project/);
  await store.openBoard('b');
  mock.timers.tick(60_000);
  await settle();
  assert.equal(store.get().open!.slug, 'b');
  assert.equal(texts().some((text) => text.includes('Chưa lưu được')), false);
});

test('the open board is removed outside while one of its pictures is cut', async () => {
  const requests = [request('R001', [shot('R001-s01', ['i1'])])];
  const { disk, store, texts } = await open(world([{ slug: 'a', items: [item('i1')], requests }, { slug: 'b' }]));
  let answer = () => {};
  disk.after = (call) => (call.startsWith('readInbox') ? new Promise<void>((done) => { answer = done; }) : undefined);
  await bring(disk, 'R001-s01.png', 'x');
  disk.boards.delete('a');
  disk.emit({ type: 'changed', slug: 'a' });
  await settle();
  answer();
  await settle();
  assert.deepEqual([store.get().open, store.get().working], [null, null]);
  assert.deepEqual(texts(), ['Board “a” không còn trong project, có thể nó đã bị bỏ ở cửa sổ khác. Hãy mở board khác.']);
});

test('going to another board saves this one first, also what is typed meanwhile', async () => {
  const { disk, store, frame } = await open(three());
  store.editItem('i1', { name: 'Trước' });
  store.setView({ search: 'gấu', chosen: ['v1'], rejected: true, item: 'i1', left: 'items', right: 'style' });
  let answer = () => {};
  disk.after = (call) => (call === 'loadBoard b' ? new Promise<void>((done) => { answer = done; }) : undefined);
  const going = store.openBoard('b');
  await settle();
  assert.deepEqual(disk.log, ['saveItems i1', 'loadBoard b']);
  store.editItem('i2', { name: 'Trong lúc chờ' });
  answer();
  await going;
  const { search, chosen, rejected, item: form, left, right } = store.get().view;
  assert.deepEqual([store.get().open!.slug, search, chosen, rejected, form, left, right], ['b', '', [], false, null, 'items', 'style']);
  assert.deepEqual([...disk.boards.get('a')!.items.values()].map(({ name }) => name), ['Trước', 'Trong lúc chờ']);
  assert.deepEqual(frame.posted.at(-1), { source: 'ikame-asset-board', type: 'dirty', dirty: false });
});

test('a second click on a board opens it once', async () => {
  const { disk, store } = await open(three());
  let answer = () => {};
  disk.after = (call) => (call === 'loadBoard b' ? new Promise<void>((done) => { answer = done; }) : undefined);
  const both = [store.openBoard('b'), store.openBoard('b')];
  await settle();
  answer();
  await Promise.all(both);
  // Read a second time it could replace what was joined in the meantime by something older.
  assert.deepEqual([store.get().open!.slug, disk.log.filter((call) => call === 'loadBoard b').length], ['b', 1]);
});

test('a board that cannot be saved is not left behind', async () => {
  const { disk, store } = await open(three());
  store.editItem('i1', { name: 'A' });
  disk.before = (call) => { if (call.startsWith('save')) throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await assert.rejects(store.openBoard('b'), /Ổ đĩa đã đầy/);
  assert.equal(store.get().open!.slug, 'a');
  disk.before = () => undefined;
  await store.openBoard('b');
  assert.equal(disk.boards.get('a')!.items.get('i1')!.name, 'A');
});

test('a new board is opened and listed, and starts as the last one was set', async () => {
  const { disk, store } = await open(three());
  const settings = { styleId: 's1', variants: 5, mode: 'single', order: 'own', template: 'Vẽ <ten>' } as const;
  store.setBoard({ ...settings, export: { pattern: '{ten}-{so2}', square: true } });
  await store.createBoard('Zoo');
  const { open: now, project } = store.get();
  assert.deepEqual([now!.slug, now!.board.name, project!.boards.map(({ name }) => name)], ['zoo', 'Zoo', ['a', 'b', 'c', 'Zoo']]);
  store.addItems([{ code: '', name: 'Voi', note: '', wanted: 1, size: null, start: 1 }]);
  store.renameBoard('  Sở thú  ');
  store.renameBoard('   ');
  assert.deepEqual(store.get().project!.boards.at(-1), { slug: 'zoo', name: 'Sở thú', items: 1 });
  await store.flush();
  const { id, format, name, ...rest } = disk.boards.get('zoo')!.board;
  assert.deepEqual([name, rest], ['Sở thú', { ...settings, export: disk.boards.get('a')!.board.export }]);
  assert.deepEqual([rest.export.pattern, id === disk.boards.get('a')!.board.id], ['{ten}-{so2}', false]);
  disk.before = (call) => { if (call.startsWith('createBoard')) throw new ApiError(400, 'Board cần có tên.'); };
  await assert.rejects(store.createBoard('x'), { name: 'ApiError', message: 'Board cần có tên.' });
  assert.equal(store.get().open!.slug, 'zoo');
});

test('the first board of a project takes the only style there is, and none when there are several', async () => {
  const one = await open(world([], [style('s1')]));
  await one.store.createBoard('Zoo');
  assert.equal(one.store.get().open!.board.styleId, 's1');
  const two = await open(world([], [style('s1'), style('s2')]));
  await two.store.createBoard('Zoo');
  assert.equal(two.store.get().open!.board.styleId, null);
});

test('removing a board opens the next one, removing another one changes the list only', async () => {
  const at = await open(three());
  const { disk, store } = at;
  await store.deleteBoard('c');
  assert.deepEqual([store.get().open!.slug, slugs(at), [...disk.boards.keys()]], ['a', ['a', 'b'], ['a', 'b']]);
  store.editItem('i1', { name: 'Cuối cùng' });
  const { items } = disk.boards.get('a')!;
  assert.equal(store.get().canUndo, true);
  await store.deleteBoard('a');
  assert.equal(items.get('i1')!.name, 'Cuối cùng');
  assert.deepEqual([store.get().open!.slug, slugs(at), [...disk.boards.keys()]], ['b', ['b'], ['b']]);
  await store.deleteBoard('b');
  assert.deepEqual([store.get().open, slugs(at), disk.boards.size, store.get().ready], [null, [], 0, true]);
  // A new one of the same name begins without the steps of the old one.
  await store.createBoard('A');
  assert.deepEqual([store.get().open!.slug, store.get().canUndo], ['a', false]);
});

test('settings of the board stay inside the limits of the file', async () => {
  const { disk, store } = await open(three());
  store.setBoard({ variants: 99, export: { margin: -3, square: true } });
  await store.flush();
  const { board } = disk.boards.get('a')!;
  assert.deepEqual([board.variants, board.export.margin, board.export.square, board.export.pattern], [8, 0, true, '{ma}-{so}']);
  assert.deepEqual(store.get().open!.board, board);
  disk.log.length = 0;
  store.setBoard({ variants: 8, export: { square: true } });
  await store.flush();
  assert.deepEqual(disk.log, []);
});
