import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tilesOf } from '../../../src/core/places.ts';
import type { Ask, Request } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { bring, item, open, outside, request, settle, shot, style, variant, world, type World } from './fake.ts';

const items = () => ['i1', 'i2', 'i3'].map((id) => item(id));
const board = (...requests: Request[]) => world([{ slug: 'a', items: items(), requests }]);
/** Pictures of these items, and a new version of this picture. */
const of = (...ids: string[]): Ask => ({ kind: 'items', items: ids });
const again = (picture: string, wish = 'màu đỏ'): Ask => ({ kind: 'again', pictures: [picture], wish, together: false });
const written = (disk: World, id: string) => disk.boards.get('a')!.requests.get(id)!;
/** The requests a line for the chat speaks of, in its order. */
const asked = (line: string) => [...line.matchAll(/requests\/(R\d+[a-z]*)\.md/g)].map(([, id]) => id!);
/** The pictures the agent is told to draw. */
const drawn = (text: string) => [...text.matchAll(/^### \d+\. (\S+)$/gm)].map(([, file]) => file);

test('a request saves what is unsaved, then writes itself with its text, and returns the line for the chat', async () => {
  const { disk, store, shots } = await open(board());
  store.editItem('i1', { name: 'Gấu bông' });
  const { items: wanted, shots: calls, pictures, minutes, problem } = store.planRequest(of('i1', 'i2'));
  assert.deepEqual([wanted, calls, pictures, minutes, problem], [['i1', 'i2'], 3, 6, 3, null]);
  const { line, request: id } = await store.makeRequest(of('i1', 'i2'));
  assert.deepEqual(asked(line), [id]);
  assert.match(id, /^R001[a-z]{4}$/);
  assert.deepEqual(disk.log, ['saveItems i1', `saveRequest ${id}`]);
  assert.ok(line.includes(`"/du-an/game/asset-board/boards/a/requests/${id}.md"`), line);
  const { text } = written(disk, id);
  assert.ok(text.includes('Gấu bông') && text.includes(`/du-an/game/asset-board/boards/a/inbox/${id}-s03.png`), text);
  assert.deepEqual(shots(), ['waiting', 'waiting', 'waiting']);
  // Its pictures have places on the canvas from now on, which go into the file of the layout a moment later.
  await store.flush();
  assert.deepEqual(disk.log.slice(2), ['saveLayout a']);
  await store.flush();
  assert.equal(disk.log.length, 3);
});

test('what somebody else changed a moment ago is in a request, though nobody has told the page yet', async () => {
  const { disk, store } = await open(board(request('R001', [shot('R001-s01', ['i2'], { state: 'failed', reason: 'Busy' })])));
  const { items: files } = disk.boards.get('a')!;
  for (const id of ['i1', 'i2']) { store.editItem(id, { note: 'có dây cót' }); files.set(id, { ...files.get(id)!, name: `${id} của bạn` }); }
  await store.resumeRequests(['R001']);
  assert.match(written(disk, 'R001').request.shots[0]!.prompt, /i2 của bạn.*có dây cót/s);
  store.editItem('i1', { note: 'biết đi' });
  files.set('i1', { ...files.get('i1')!, name: 'Gấu của bạn' });
  const { request: id } = await store.makeRequest(of('i1'));
  assert.match(written(disk, id).request.shots[0]!.prompt, /Gấu của bạn.*biết đi/s);
});

test('pressed twice there is one request, different ones get different numbers', async () => {
  const { disk, store } = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1')] }), item('i2')] }]));
  const asks = [of('i1', 'i2'), of('i1', 'i2'), again('v1'), again('v1'), again('v1', 'màu xanh')];
  const made = await Promise.all(asks.map((ask) => store.makeRequest(ask)));
  const ids = made.flatMap(({ line }) => asked(line));
  assert.deepEqual(ids, made.map(({ request: id }) => id));
  assert.deepEqual(ids.map((id) => id.slice(0, 4)), ['R001', 'R001', 'R002', 'R002', 'R003']);
  assert.deepEqual([ids[0], ids[2]], [ids[1], ids[3]]);
  assert.deepEqual(disk.log.filter((call) => call.startsWith('saveRequest')), [ids[0], ids[2], ids[4]].map((id) => `saveRequest ${id}`));
  assert.deepEqual(store.get().open!.requests.map(({ id }) => id), [ids[0], ids[2], ids[4]]);
  // Once it is there, the same words ask for more.
  assert.match((await store.makeRequest(asks[0]!)).request, /^R004/);
});

test('a request that cannot be made or written says why, leaves nothing behind and is not tried again', async () => {
  const { disk, store } = await open(board());
  store.setBoard({ template: 'không có dấu' });
  await assert.rejects(store.makeRequest(of('i1')), (error: Error) => error instanceof ApiError && error.message === store.planRequest(of('i1')).problem);
  store.setBoard({ template: '<ten>' });
  disk.before = (call) => { if (call.startsWith('saveRequest')) throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await assert.rejects(store.makeRequest(of('i1')), { name: 'ApiError', status: 500, message: 'Ổ đĩa đã đầy.' });
  assert.deepEqual([store.get().open!.requests, store.get().open!.layout.places, store.get().notices], [[], {}, []]);
  disk.before = () => undefined;
  // The answer got lost and the request is there all the same: it is shown with the next reading, so that it can be given up.
  disk.after = (call) => { if (call.startsWith('saveRequest')) throw new ApiError(0, 'Không kết nối được.'); };
  await assert.rejects(store.makeRequest(of('i1')), { name: 'ApiError', status: 0 });
  disk.after = () => undefined;
  await outside(disk, () => {});
  assert.deepEqual(store.get().open!.requests.map(({ id }) => id.slice(0, 4)), ['R001']);
  assert.match((await store.makeRequest(of('i1'))).request, /^R002/);
});

test('when the edits cannot be saved there is no request either', async () => {
  const { disk, store } = await open(board());
  store.editItem('i1', { name: 'A' });
  disk.before = (call) => { if (call.startsWith('saveItems')) throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await assert.rejects(store.makeRequest(of('i1')), (error: Error) => error.message === store.get().notices[0]!.text);
  assert.equal(disk.log.some((call) => call.startsWith('saveRequest')), false);
  assert.deepEqual(store.get().open!.requests, []);
});

test('a new version sends the picture it starts from, and remembers it', async () => {
  const { disk, store, row } = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1')] })], board: { variants: 1 } }]));
  const { request: id } = await store.makeRequest(again('v1', 'màu đỏ gạch'));
  assert.match(written(disk, id).text, /màu đỏ gạch/);
  assert.match(written(disk, id).text, /\/boards\/a\/images\/v1\.png/);
  await bring(disk, `${id}-s01.png`, 'x');
  assert.deepEqual(row('i1')!.variants.map(({ parent, requestId }) => [parent, requestId]), [[null, null], ['v1', id]]);
  await assert.rejects(store.makeRequest(again('gone')), { name: 'ApiError', message: /không còn trên board/ });
});

test('asked for again: the files hold what failed or never came, in the words of now, and not what is there by now', async () => {
  const { disk, store, shots, row } = await open(board(request('R001', [
    shot('R001-s01', ['i1'], { state: 'done' }), shot('R001-s02', ['i2'], { state: 'failed', reason: 'rejected by the safety system' }),
    shot('R001-s03', ['i3']), shot('R001-s04', ['i1']),
  ])));
  store.editItem('i2', { name: 'Hộp nhạc', note: 'gỗ' });
  // It arrived a moment ago and nobody has told the page yet.
  disk.drop('a', 'R001-s04.png', 'x');
  assert.deepEqual(asked(await store.resumeRequests(['R001'])), ['R001']);
  assert.deepEqual(shots(), ['done', 'waiting', 'waiting', 'done']);
  const { text, request: saved } = written(disk, 'R001');
  assert.deepEqual(drawn(text), ['R001-s02.png', 'R001-s03.png']);
  assert.ok(text.includes('Hộp nhạc') && text.includes('gỗ'), text);
  assert.deepEqual(saved.shots.map(({ state, reason }) => [state, reason]), [['done', null], ['waiting', null], ['waiting', null], ['done', null]]);
  assert.equal(row('i1')!.variants.length, 1);
});

test('several at once give one line in the order they were asked for, without those of another machine', async () => {
  const requests = ['R001abcd', 'R002abcd', 'R003abcd', 'R004abcd'].map((id, n) => request(id, [shot(`${id}-s01`, ['i1'], { state: n === 2 ? 'done' : 'waiting' })]));
  const { disk, store } = await open(world([{ slug: 'a', items: items(), requests, elsewhere: ['R002abcd'] }]));
  const line = await store.resumeRequests(['R004abcd', 'R002abcd', 'R003abcd', 'R001abcd']);
  assert.deepEqual(asked(line), ['R004abcd', 'R001abcd']);
  assert.deepEqual(disk.log.filter((call) => call.startsWith('saveRequest')), ['saveRequest R001abcd', 'saveRequest R004abcd']);
  await assert.rejects(store.resumeRequests(['R002abcd']), { name: 'ApiError', message: /tạo ở máy khác/ });
  await assert.rejects(store.resumeRequests(['R002abcd', 'R003abcd']), { name: 'ApiError', message: /không còn chờ ảnh nào/ });
});

test('a picture that comes while the request is written again keeps its place, here and in another window', async () => {
  const old = request('R001', [shot('R001-s01', ['i1'], { state: 'failed', reason: 'Busy' }), shot('R001-s02', ['i2']), shot('R001-s03', ['i3'])]);
  const { disk, store, shots } = await open(board(old));
  let answer: (() => void) | null = null;
  disk.before = (call) => (call === 'saveRequest R001' && !answer ? new Promise<void>((done) => { answer = done; }) : undefined);
  const asking = store.resumeRequests(['R001']);
  await settle();
  await bring(disk, 'R001-s02.png', 'x');
  // The other window has taken in the third one.
  const { requests } = disk.boards.get('a')!;
  const seen = requests.get('R001')!.request;
  requests.set('R001', { text: '', request: { ...seen, shots: seen.shots.with(2, { ...seen.shots[2]!, state: 'done' }) } });
  answer!();
  assert.deepEqual(asked(await asking), ['R001']);
  await settle();
  assert.deepEqual(shots(), ['waiting', 'done', 'done']);
  assert.deepEqual(written(disk, 'R001').request.shots.map(({ state }) => state), ['waiting', 'done', 'done']);
  assert.deepEqual(drawn(written(disk, 'R001').text), ['R001-s01.png']);
});

test('a request that has to wait for an unsaved item is not handed to the chat with its old text', async () => {
  const old = request('R001', [shot('R001-s01', ['i2'], { state: 'done' }), shot('R001-s02', ['i1'], { state: 'failed', reason: 'Busy' })]);
  const { disk, store } = await open(board(old));
  disk.torn.add('boards/a/items/i2');
  store.editItem('i2', { name: 'Của tôi' });
  await assert.rejects(store.resumeRequests(['R001']), { name: 'ApiError', message: /^Chưa ghi lại được yêu cầu/ });
  assert.equal(disk.log.some((call) => call.startsWith('saveRequest')), false);
  await outside(disk, () => { disk.torn.clear(); });
  assert.deepEqual(drawn(written(disk, 'R001').text), ['R001-s02.png']);
  assert.deepEqual(asked(await store.resumeRequests(['R001'])), ['R001']);
});

test('given up: nothing is waited for any more, and there is nothing to ask for again', async () => {
  const { disk, store, shots } = await open(board(request('R001', [shot('R001-s01', ['i1']), shot('R001-s02', ['i2'], { state: 'done' })])));
  store.stopRequest('R001');
  assert.deepEqual(shots(), ['cancelled', 'done']);
  await store.flush();
  assert.equal(written(disk, 'R001').request.shots[0]!.state, 'cancelled');
  await assert.rejects(store.resumeRequests(['R001']), { name: 'ApiError', message: /không còn chờ ảnh nào/ });
});

test('what nobody needs any more is given up when it is asked for again, on the disk too, and the chat hears only of the rest', async () => {
  const locked = item('i1', { variants: [variant('v1', { state: 'picked', slot: 1 })] });
  const requests = [
    request('R001', [shot('R001-s01', ['i1']), shot('R001-s02', ['i4'], { state: 'failed', reason: 'Busy' })]),
    request('R002', [shot('R002-s01', ['i1']), shot('R002-s02', ['i1', 'i2'])]), request('R003', [shot('R003-s01', ['i3'], { state: 'done' })]),
  ];
  const { disk, store, shots } = await open(world([{ slug: 'a', items: [locked, item('i2'), item('i3')], requests }]));
  assert.deepEqual(asked(await store.resumeRequests(['R001', 'R002', 'R003'])), ['R002']);
  assert.deepEqual(shots().map((text) => text.split(':')[0]), ['cancelled', 'cancelled', 'cancelled', 'waiting', 'done']);
  assert.deepEqual(['R001', 'R002'].map((id) => written(disk, id).request.shots.map(({ state }) => state)), [['cancelled', 'cancelled'], ['cancelled', 'waiting']]);
  assert.deepEqual([drawn(written(disk, 'R001').text), drawn(written(disk, 'R002').text)], [[], ['R002-s02.png']]);
  // The request that was complete is left alone.
  assert.deepEqual(disk.log.filter((call) => call.startsWith('saveRequest')), ['saveRequest R001', 'saveRequest R002']);
  store.removeItems(['i2']);
  await assert.rejects(store.resumeRequests(['R002']), { name: 'ApiError', message: /^Không cần vẽ thêm ảnh nào/ });
  assert.deepEqual(written(disk, 'R002').request.shots.map(({ state }) => state), ['cancelled', 'cancelled']);
  await assert.rejects(store.resumeRequests(['R002']), { name: 'ApiError', message: /không còn chờ ảnh nào/ });
});

test('without a board the plans say so', async () => {
  const { store } = await open(world());
  assert.match(store.planRequest(of('i1')).problem!, /Chưa mở board nào/);
  assert.match(store.planExport().problems[0]!.text, /Chưa mở board nào/);
  await assert.rejects(store.makeRequest(of('i1')), { name: 'ApiError', message: /Chưa mở board nào/ });
});

test('a request keeps the reference pictures of its own style when the board takes another one', async () => {
  const styles = [style('mem', { refs: ['a.png'] }), style('cung', { refs: ['b.png'] })];
  const { disk, store, shots } = await open(world([{ slug: 'a', items: [item('i1')], board: { styleId: 'mem', variants: 2 } }], styles));
  const { request: id } = await store.makeRequest(of('i1'));
  store.setBoard({ styleId: 'cung' });
  await bring(disk, `${id}-s01.png`, 'x');
  await store.flush();
  assert.deepEqual(shots(), ['done', 'waiting']);
  assert.match(written(disk, id).text, /styles\/mem\/refs\/a\.png/);
  assert.doesNotMatch(written(disk, id).text, /cung/);
  // Also when it is asked for again: its own style, as it is now.
  await outside(disk, () => { disk.styles.set('mem', style('mem', { rules: 'watercolour', refs: ['c.png'] })); });
  await store.resumeRequests([id]);
  assert.match(written(disk, id).text, /styles\/mem\/refs\/c\.png/);
  assert.match(written(disk, id).text, /watercolour/);
});

test('words for a thing that is not on the board yet: it comes there as an item of its own, once, with places for its pictures', async () => {
  const { disk, store, row } = await open(world([{ slug: 'a', items: [item('i1')], board: { variants: 2 } }]));
  const ask: Ask = { kind: 'new', text: ' gấu trúc bông, đen trắng, ôm cành trúc ' };
  const { items: known, shots: calls, pictures, problem } = store.planRequest(ask);
  assert.deepEqual([known, calls, pictures, problem], [[], 2, 2, null]);
  const [first, second] = await Promise.all([store.makeRequest(ask), store.makeRequest(ask)]);
  assert.deepEqual(first, second);
  const [, made, ...more] = store.get().open!.items;
  assert.deepEqual([made!.name, made!.note, more], ['Gấu trúc bông', 'đen trắng, ôm cành trúc', []]);
  assert.deepEqual(disk.log, [`saveItems ${made!.id}`, `saveRequest ${first.request}`]);
  const { text, request: { shots: asked } } = written(disk, first.request);
  assert.deepEqual(asked.map(({ items: ids, from, wish }) => [ids, from, wish]), Array(2).fill([[made!.id], null, 'gấu trúc bông, đen trắng, ôm cành trúc']));
  assert.match(text, /gấu trúc bông, đen trắng, ôm cành trúc/);
  const waiting = tilesOf(store.get().open!).filter((tile) => tile.item.id === made!.id);
  assert.equal(new Set(waiting.map(({ x, y }) => `${x} ${y}`)).size, 2);
  await bring(disk, `${first.request}-s01.png`, 'x');
  assert.equal(row(made!.id)!.variants.length, 1);
  await assert.rejects(store.makeRequest({ kind: 'new', text: '  ' }), { name: 'ApiError', message: /^Gõ mô tả/ });
  assert.equal(store.get().open!.items.length, 2);
});

test('several pictures give a new version each, or one out of all of them', async () => {
  const items = [item('i1', { variants: [variant('v1'), variant('v2')] }), item('i2', { variants: [variant('v3')] })];
  const { disk, store, row } = await open(world([{ slug: 'a', items, board: { variants: 1 } }]));
  const ask = (together: boolean): Ask => ({ kind: 'again', pictures: ['v3', 'v1', 'v2'], wish: 'đặt lên khay gỗ', together });
  assert.deepEqual([false, true].map((together) => store.planRequest(ask(together)).shots), [3, 1]);
  const each = await store.makeRequest(ask(false));
  const calls = written(disk, each.request).request.shots.map(({ items: ids, from, also }) => [ids, from, also]);
  assert.deepEqual(calls, [[['i2'], 'v3', []], [['i1'], 'v1', []], [['i1'], 'v2', []]]);
  const { request: id } = await store.makeRequest(ask(true));
  const { text, request: { shots: [shot] } } = written(disk, id);
  assert.deepEqual([shot!.items, shot!.from, shot!.also, shot!.wish], [['i2'], 'v3', ['v1', 'v2'], 'đặt lên khay gỗ']);
  assert.deepEqual([...text.matchAll(/images\/(v\d)\.png/g)].map(([, name]) => name), ['v3', 'v1', 'v2']);
  await bring(disk, `${id}-s01.png`, 'x');
  const came = row('i2')!.variants.at(-1)!;
  assert.deepEqual([came.parent, tilesOf(store.get().open!).find((tile) => tile.id === came.id)!.from], ['v3', ['v3', 'v1', 'v2']]);
});

test('an item that was made for a request goes again when the request cannot be written, whatever else was done meanwhile', async () => {
  const ask: Ask = { kind: 'new', text: 'gấu trúc' };
  const start = () => open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1')] })] }]));
  const isRequest = (call: string) => call.startsWith('saveRequest');
  // Nothing else was done.
  let at = await start();
  at.disk.before = (call) => { if (isRequest(call)) throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await assert.rejects(at.store.makeRequest(ask), { message: 'Ổ đĩa đã đầy.' });
  await at.store.flush();
  assert.deepEqual([at.store.get().open!.items.length, [...at.disk.boards.get('a')!.items.keys()]], [1, ['i1']]);
  assert.deepEqual([at.store.get().canUndo, at.store.get().canRedo, at.store.get().open!.requests, at.texts()], [false, false, [], []], 'as if it had never been there');
  // It cannot even be saved itself.
  at.disk.before = (call) => { if (call.startsWith('saveItems')) throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await assert.rejects(at.store.makeRequest(ask), /Ổ đĩa đã đầy/);
  assert.equal(at.store.get().open!.items.length, 1);

  // The person went on while the server took its time, and that stays.
  at = await start();
  let refuse = () => {};
  at.disk.before = (call) => (isRequest(call) ? new Promise((_, fail) => { refuse = () => fail(new ApiError(500, 'Ổ đĩa đã đầy.')); }) : undefined);
  const asking = at.store.makeRequest(ask);
  await settle();
  at.store.place({ v1: [700, 700] });
  at.store.editItem('i1', { name: 'Gấu' });
  refuse();
  await assert.rejects(asking, { message: 'Ổ đĩa đã đầy.' });
  assert.deepEqual([at.store.get().open!.items.map(({ name }) => name), at.store.get().open!.layout.places.v1], [['Gấu'], [700, 700]]);
  at.store.undo(); at.store.undo();
  assert.deepEqual([at.row('i1')!.name, at.store.get().open!.layout.places.v1, at.store.get().canUndo], ['Món i1', [0, 0], false]);

  // Another window took the pen just then.
  at = await start();
  at.disk.before = (call) => {
    if (!isRequest(call)) return;
    at.disk.emit({ type: 'writer', writer: false });
    throw new ApiError(423, 'Một cửa sổ khác đang sửa project này.');
  };
  await assert.rejects(at.store.makeRequest(ask), { status: 423 });
  assert.equal(at.store.get().open!.items.length, 1);
});
