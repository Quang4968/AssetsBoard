/** Words by an AI, as the store sees them: who can be asked, what is lent to them, and what becomes of their answer. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AppState, Terms, Wish, Writer } from '../../../src/shared/types.ts';
import { ApiError, NeverMind } from '../../../src/web/app/api.ts';
import { writerOf } from '../../../src/web/app/way.ts';
import { item, lore, open, painter, settle, world, type World } from './fake.ts';

const terms: Terms = { who: 'lan@example.test plus -', pays: 'plan' };
const never = () => new AbortController().signal;
const board = (): World => {
  const disk = world([{ slug: 'a', items: [item('i1', { note: 'nâu' }), item('i2'), item('i3')] }, { slug: 'b' }]);
  disk.painter = painter();
  disk.writers = [{ id: 'chatgpt', way: 'here', key: null }, { id: 'gemini', way: 'key', key: 'gKz7' }, { id: 'claude', way: null, key: null }];
  disk.lore = [lore('one', { isOn: true, text: 'Vải len.' }), lore('two')];
  return disk;
};

test('who writes: whoever the person has said, else one they have connected, else ChatGPT where it can be asked', () => {
  const who = (writer: Writer['id'] | null, ...writers: Writer[]) => writerOf({ writers, view: { writer } } as unknown as AppState);
  const [chatgpt, gemini, claude]: Writer[] = [{ id: 'chatgpt', way: 'here', key: null }, { id: 'gemini', way: null, key: null }, { id: 'claude', way: 'key', key: 'x' }];
  assert.deepEqual([who(null, chatgpt!, gemini!, claude!), who('gemini', chatgpt!, gemini!, claude!), who(null, chatgpt!, gemini!), who(null, gemini!)], ['claude', 'gemini', 'chatgpt', 'gemini']);
  assert.equal(who('chatgpt', gemini!, claude!), 'claude', 'one that is not to be asked here');
  assert.equal(writerOf({ writers: null, view: { writer: null } } as unknown as AppState), 'gemini');
});

test('nobody knows of anybody who writes until somebody has asked', async () => {
  const { disk, store } = await open(board());
  assert.deepEqual([store.get().project!.writes, store.get().writers, store.get().lore], [true, null, null]);
  await store.lookAtWriters();
  assert.deepEqual([store.get().writers, store.get().lore!.map(({ id, isOn }) => `${id} ${isOn}`)], [disk.writers, ['one true', 'two false']]);
});

test('what is written is about the board as it is now, and changes nothing by itself', async () => {
  const { disk, store } = await open(board());
  store.editItem('i1', { name: 'Gấu' });
  const wish: Wish = { kind: 'words', words: 'gấu bông', pictures: [], together: false };
  assert.deepEqual(await store.write('gemini', wish, null, never()), { kind: 'words', text: 'gấu bông, tròn và bóng', lent: 1 });
  assert.deepEqual([disk.boards.get('a')!.items.get('i1')!.name, disk.wishes], ['Gấu', [{ by: 'gemini', wish, terms: null }]], 'it is saved before anybody writes');
  await store.write('chatgpt', wish, terms, never());
  assert.deepEqual(disk.wishes[1]!.terms, terms);
  await assert.rejects(store.write('claude', wish, null, never()), { name: 'ApiError', message: 'Chưa nối với AI này.' });
});

test('once the person does not want it any more nobody waits for the answer', async () => {
  const { disk, store } = await open(board());
  const [stop, held] = [new AbortController(), Promise.withResolvers<void>()];
  disk.before = (call) => (call.startsWith('write') ? held.promise : undefined);
  const asked = store.write('gemini', { kind: 'words', words: 'x', pictures: [], together: false }, null, stop.signal);
  await settle();
  stop.abort();
  await assert.rejects(asked, NeverMind);
  held.resolve();
  assert.deepEqual(store.get().notices, []);
});

test('the notes of many items are one step', async () => {
  const { store } = await open(board());
  const notes = () => store.get().open!.items.map(({ note }) => note);
  store.editNotes([{ id: 'i1', note: 'nâu, mềm' }, { id: 'i2', note: 'xanh' }, { id: 'gone', note: 'x' }]);
  assert.deepEqual(notes(), ['nâu, mềm', 'xanh', '']);
  store.undo();
  assert.deepEqual([notes(), store.get().canUndo], [['nâu', '', ''], false]);
  store.redo();
  assert.deepEqual(notes(), ['nâu, mềm', 'xanh', '']);
  store.undo();
  store.editNotes([{ id: 'i1', note: 'nâu' }]);
  assert.deepEqual([store.get().canUndo, store.get().canRedo], [false, true], 'nothing is another now: that is no step');
});

test('a note that another window writes while the AI is at it is known once the answer is there, also when nobody has told the page yet, and what is made of the answer is saved at once', async () => {
  const { disk, store } = await open(board());
  const { items } = disk.boards.get('a')!;
  disk.after = (call) => { if (call.startsWith('write')) items.set('i2', { ...items.get('i2')!, note: 'của Lan' }); };
  const came = await store.write('gemini', { kind: 'notes', items: ['i1', 'i2'] }, null, never());
  assert.deepEqual([came.kind === 'notes' && came.notes.length, store.get().open!.items.map(({ note }) => note)], [2, ['nâu', 'của Lan', '']]);
  store.editNotes([{ id: 'i1', note: 'nâu, mềm' }]);
  await settle();
  assert.deepEqual([...items.values()].map(({ note }) => note), ['nâu, mềm', 'của Lan', '']);
});

test('a key is kept once it opens the door, and forgotten when the person says so', async () => {
  const { store } = await open(board());
  await assert.rejects(store.keepKey('claude', 'hai từ'), { name: 'ApiError', status: 400 });
  await store.keepKey('claude', 'sk-ant-0123456789-abcdWXYZ');
  assert.deepEqual(store.get().writers!.map(({ key }) => key), [null, 'gKz7', 'WXYZ']);
  await store.keepKey('gemini', null);
  assert.deepEqual(store.get().writers!.map(({ key }) => key), [null, null, 'WXYZ']);
});

test('from the moment it is said an AI is asked in the other way, and a key that is not used stays', async () => {
  const { disk, store } = await open(board());
  await store.useWay('gemini', 'here');
  assert.deepEqual(store.get().writers![1], { id: 'gemini', way: 'here', key: 'gKz7' });
  await store.useWay('gemini', 'key');
  await store.useWay('claude', 'here');
  assert.deepEqual(store.get().writers!.map(({ way }) => way), ['here', 'key', 'here']);
  assert.equal((await store.write('claude', { kind: 'words', words: 'gấu', pictures: [], together: false }, null, never())).kind, 'words');
  assert.equal(disk.wishes.at(-1)!.by, 'claude');
});

test('how the one on this machine is, and what a step has made of it, is known; as long as nothing is another now nobody hears of a look', async () => {
  const { disk, store } = await open(board());
  assert.deepEqual(store.get().locals, {});
  await store.lookAtLocal('claude');
  assert.deepEqual([store.get().locals.claude!.state, store.get().locals.gemini], ['missing', undefined]);
  await settle();
  let told = 0;
  store.subscribe(() => { told++; });
  for (let n = 0; n < 3; n++) await store.lookAtLocal('claude');
  await settle();
  assert.equal(told, 0);
  await store.stepTo('gemini', 'get');
  assert.deepEqual([disk.log.at(-1), store.get().locals.gemini!.state, store.get().locals.claude!.state], ['stepTo gemini get', 'getting', 'missing']);
  // A slow look that began before the step: it says how it was.
  const held = Promise.withResolvers<void>();
  disk.after = (call) => (call === 'local gemini' ? held.promise : undefined);
  const looking = store.lookAtLocal('gemini');
  await settle();
  await store.stepTo('gemini', 'signIn');
  held.resolve();
  await looking;
  assert.equal(store.get().locals.gemini!.state, 'signing');
  await store.stepTo('gemini', 'get');
  disk.before = () => { throw new ApiError(502, 'Chưa tải được.'); };
  await assert.rejects(store.stepTo('gemini', 'get'), { name: 'ApiError', message: 'Chưa tải được.' });
  assert.equal(store.get().locals.gemini!.state, 'getting', 'as it was seen last');
});

test('what is lent shows at once, and as it is when that fails', async () => {
  const { disk, store } = await open(board());
  await store.lookAtWriters();
  const on = () => store.get().lore!.filter(({ isOn }) => isOn).map(({ id }) => id);
  const asked = store.lend(['two']);
  assert.deepEqual(on(), ['two']);
  await asked;
  disk.before = (call) => { if (call.startsWith('lend')) throw new ApiError(500, 'Không ghi được.'); };
  await assert.rejects(store.lend(['one', 'two']), { message: 'Không ghi được.' });
  assert.deepEqual(on(), ['two']);
  disk.before = () => { throw new ApiError(0, 'Không kết nối được.'); };
  await assert.rejects(store.lend([]));
  assert.deepEqual(on(), ['two'], 'also when the server is gone');
});

test('a file the person brings is lent from then on, and one that is no text is refused by its name', async () => {
  const { store } = await open(board());
  await assert.rejects(store.bringLore(new File(['x'], 'ảnh.png')), { message: /^ảnh\.png: Chỉ nhận file chữ/ });
  await store.bringLore(new File(['Nét tròn.'], 'khach.md'));
  const mine = store.get().lore!.filter(({ from }) => from === 'own');
  assert.deepEqual(mine.map(({ name, isOn }) => [name, isOn]), [['khach', true]]);
  assert.equal(await store.readLore(mine[0]!.id), 'Nét tròn.');
  await store.dropLore(mine[0]!.id);
  assert.equal(store.get().lore!.some(({ from }) => from === 'own'), false);
});
