/** Pictures by ChatGPT, as the store sees them: who is asked, what is told meanwhile, and what is left when nobody draws any more. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppState, Artist, Ask, Painter } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { wayOf } from '../../../src/web/app/way.ts';
import { bring, host, item, open, painter, request, settle, shot, variant, world, type World } from './fake.ts';

const board = (patch: Partial<Painter> | null = {}, requests = [] as ReturnType<typeof request>[]): World => {
  const disk = world([{ slug: 'a', items: [item('i1'), item('i2')], requests, board: { variants: 1 } }, { slug: 'b' }]);
  disk.painter = patch && painter(patch);
  return disk;
};
const ask: Ask = { kind: 'items', items: ['i1', 'i2'] };
const told = (disk: World) => { disk.emit({ type: 'painter', painter: disk.painter! }); return settle(); };

test('who draws: what the person has chosen, else what is usual here, and never what is not there', () => {
  const way = (paints: boolean, usual: Artist, artist: Artist | null, askAgent = false) =>
    wayOf({ project: { paints, usual }, can: { askAgent, reveal: false }, view: { artist } } as unknown as AppState);
  assert.deepEqual([way(true, 'chatgpt', null), way(true, 'chat', null), way(false, 'chatgpt', 'chatgpt')], ['chatgpt', 'copy', 'copy']);
  assert.deepEqual([way(true, 'chat', 'chatgpt'), way(true, 'chatgpt', 'chat')], ['chatgpt', 'copy']);
  assert.deepEqual([way(true, 'chat', null, true), way(true, 'chat', 'chatgpt', true)], ['chat', 'chatgpt'], 'also in an app with a chat box of its own');
});

test('a request says who draws it, and its text is no work for anybody else', async () => {
  const { disk, store } = await open(board());
  store.setView({ artist: 'chatgpt' });
  assert.equal(store.planRequest({ ...ask, versions: 13 }).minutes, 3, 'six at a time');
  await store.makeRequest(ask);
  store.setView({ artist: 'chat' });
  assert.equal(store.planRequest({ ...ask, versions: 13 }).minutes, 13);
  await store.makeRequest(ask);
  const saved = [...disk.boards.get('a')!.requests.values()];
  assert.deepEqual(saved.map(({ request: { by, format } }) => [by, format]), [['chatgpt', 3], [undefined, 1]]);
  assert.deepEqual(saved.map(({ text }) => text.includes('Không còn ảnh nào phải tạo')), [true, false]);
});

test('while it draws a quiet line says how far it is, and why nothing goes on', async () => {
  const { disk, store } = await open(board());
  const { request: id } = await store.makeRequest(ask);
  const line = () => store.get().working;
  await store.paint([id]);
  await settle();
  assert.deepEqual([line(), disk.log.at(-1)], ['ChatGPT đang vẽ, còn 2 ảnh', `draw a ${id} plan`]);
  disk.painter = { ...disk.painter!, waits: 'Mất kết nối' };
  await told(disk);
  assert.equal(line(), 'Mất kết nối');
  disk.painter = { ...disk.painter!, waits: null };
  await store.openBoard('b');
  await told(disk);
  assert.equal(line(), 'ChatGPT đang vẽ cho board khác');
  await store.openBoard('a');
  const { file } = store.get().open!.requests[0]!.shots[0]!;
  await bring(disk, file, 'xx');
  await told(disk);
  assert.deepEqual([line(), store.get().left], [null, []]);
});

test('what it was asked for and does not draw any more is told once the board is open, not while a picture only lies in the inbox', async () => {
  const mine = (id: string, ...files: string[]) => request(id, files.map((file) => shot(file, ['i1'])), { by: 'chatgpt', format: 3 });
  const disk = board({ drawing: ['R002-s01.png'] }, [mine('R001', 'R001-s01'), mine('R002', 'R002-s01'), mine('R003', 'R003-s01'), request('R004', [shot('R004-s01', ['i1'])])]);
  disk.drop('a', 'R003-s01.png', 'x');
  const { store } = await open(disk);
  assert.deepEqual(store.get().left, ['R001'], 'R002 is being drawn, R003 has come, R004 is a matter of the chat');
  store.stopRequest('R001');
  await settle();
  assert.deepEqual([store.get().left, store.get().notices.at(-1)!.text], [[], 'Đã bỏ chờ 1 ảnh.'], 'nothing can come of it any more');
});

test('after the server was started anew it draws nothing, and the page hears of that', async () => {
  const { disk, store } = await open(board());
  const { request: id } = await store.makeRequest(ask);
  await store.paint([id]);
  disk.painter = { ...disk.painter!, drawing: [] };
  disk.emit({ type: 'hello', writer: true, painter: disk.painter });
  await settle();
  assert.deepEqual([store.get().left, store.get().working], [[id], null]);
  await store.paint([id]);
  assert.deepEqual(store.get().left, []);
});

test('a word that does not get through leaves the request to be drawn later', async () => {
  const { disk, store } = await open(board());
  const { request: id } = await store.makeRequest(ask);
  disk.before = (call) => { if (call.startsWith('draw')) throw new ApiError(502, 'ChatGPT trên máy này không trả lời.'); };
  await assert.rejects(store.paint([id]), /không trả lời/);
  assert.deepEqual(store.get().left, [id]);
});

test('taken back or given up it is said without the chat, which knows nothing of it', async () => {
  const { store, texts } = await open(board());
  store.setView({ artist: 'chatgpt' });
  await store.makeRequest(ask);
  store.undo();
  assert.deepEqual(texts(), ['Đã bỏ các ảnh vừa nhờ ChatGPT vẽ.']);
  store.redo();
  assert.deepEqual(texts(), []);
  store.stopRequest(store.get().open!.requests[0]!.id);
  assert.deepEqual(texts(), ['Đã bỏ chờ 2 ảnh.']);
});

test('gone on with by somebody else it is theirs, also when another window has just written it', async () => {
  const failed = () => request('R001', [shot('R001-s01', ['i1'], { state: 'failed', reason: 'bận' }), shot('R001-s02', ['i2'])]);
  const disk = board({}, [failed()]);
  const [one, two] = [await open(disk), await open(disk)];
  await bring(disk, 'R001-s02.png', 'x');
  one.store.setView({ artist: 'chatgpt' });
  await one.store.resumeRequests(['R001']);
  const saved = disk.boards.get('a')!.requests.get('R001')!.request;
  assert.deepEqual([saved.by, saved.format, saved.shots.map(({ state }) => state)], ['chatgpt', 3, ['waiting', 'done']]);
  disk.tell();
  await settle();
  two.store.setView({ artist: 'chat' });
  await two.store.resumeRequests(['R001']);
  assert.equal(disk.boards.get('a')!.requests.get('R001')!.request.by, undefined);
});

test('how it is comes from the server, and is not asked for again and again', async () => {
  const { disk, store } = await open(board({ state: 'looking' }));
  assert.equal(store.get().painter!.state, 'looking', 'told with the first greeting');
  disk.painter = painter({ used: 40 });
  await store.lookAtPainter(1000);
  await store.lookAtPainter(1000);
  assert.deepEqual([store.get().painter!.used, disk.log.filter((call) => call === 'painter').length], [40, 1]);
  await store.lookAtPainter();
  assert.equal(disk.log.filter((call) => call === 'painter').length, 2);
  await store.signIn();
  assert.equal(store.get().painter!.state, 'signing');
  const other = await open(board(null));
  assert.deepEqual([other.store.get().painter, other.store.get().project!.paints], [null, false]);
});

test('the choice outlives the page', async () => {
  const disk = board();
  const { store } = await open(disk);
  assert.equal(store.get().view.artist, null);
  store.setView({ artist: 'chat' });
  assert.equal((await open(disk, { frame: host() })).store.get().view.artist, 'chat');
  assert.equal(variant('v').state, 'new');
});
