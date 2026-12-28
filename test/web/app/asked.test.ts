/** A request is a step: its pictures are given up with an undo and waited for again with a redo, and some of them come all the same. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tilesOf } from '../../../src/core/places.ts';
import { pictureId } from '../../../src/core/request.ts';
import type { Ask, Request } from '../../../src/shared/types.ts';
import { bring, item, open, outside, settle, variant, world, type World } from './fake.ts';

const two = (variants = 1) => world([
  { slug: 'a', items: [item('i1', { variants: [variant('v1')] }), item('i2')], board: { variants } }, { slug: 'b', items: [item('i1')], board: { variants } },
]);
type Page = Awaited<ReturnType<typeof open>>;
const can = ({ store }: Page) => [store.get().canUndo, store.get().canRedo];
const names = ({ store }: Page) => store.get().open!.items.map(({ name, variants }) => `${name} ${variants.length}`);
const tiles = ({ store }: Page) => tilesOf(store.get().open!);
/** How many empty places wait for a picture. */
const frames = (at: Page) => tiles(at).filter(({ coming }) => coming).length;
const of = (...items: string[]): Ask => ({ kind: 'items', items });
/** The pictures of a request that was made on this page, as the agent names them. */
const filesOf = ({ store }: Page, n = 0) => store.get().open!.requests[n]!.shots.map(({ file }) => file);
/** The text the agent reads. */
const told = (disk: World, n = 0) => [...disk.boards.get('a')!.requests.values()][n]!.text;
/** Pairs of frames that cover each other. */
const covered = (at: Page) => {
  const all = tiles(at);
  return all.flatMap((a, n) => all.slice(n + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} ${b.id}`));
};
const GIVEN_UP = 'Đã bỏ chờ các ảnh vừa yêu cầu. Nếu đã gửi vào chat thì ảnh vẫn có thể về.';

test('undo gives up the pictures that were just asked for, redo waits for them again, and the file for the agent follows', async () => {
  const at = await open(two(2));
  const { store, disk } = at;
  store.editItem('i1', { name: 'Gấu' });
  await store.makeRequest(of('i2'));
  const places = tiles(at);
  assert.deepEqual([frames(at), can(at)], [2, [true, false]]);
  store.undo();
  assert.deepEqual([frames(at), at.shots(), at.texts(), can(at)], [0, ['cancelled', 'cancelled'], [GIVEN_UP], [true, true]]);
  await store.flush();
  assert.match(told(disk), /Không còn ảnh nào phải tạo/);
  store.redo();
  assert.deepEqual([tiles(at), at.shots(), can(at)], [places, ['waiting', 'waiting'], [true, false]], 'where they waited before');
  await store.flush();
  assert.ok(filesOf(at).every((file) => told(disk).includes(`### ${filesOf(at).indexOf(file) + 1}. ${file}`)));
  store.undo(); store.undo();
  assert.deepEqual([names(at), can(at)], [['Món i1 1', 'Món i2 0'], [false, true]], 'the step before it is next');
});

test('when some pictures have come, undo gives up the others; a request that is through is passed over', async () => {
  const at = await open(two(2));
  const { store, disk } = at;
  store.editItem('i1', { name: 'Gấu' });
  await store.makeRequest(of('i2'));
  const [first, second] = filesOf(at);
  await bring(disk, first!, 'x');
  store.undo();
  assert.deepEqual([names(at), at.shots(), frames(at)], [['Gấu 1', 'Món i2 1'], ['done', 'cancelled'], 0]);
  store.redo();
  assert.deepEqual([at.shots(), frames(at)], [['done', 'waiting'], 1]);
  await bring(disk, second!, 'x');
  store.undo();
  assert.deepEqual([names(at), at.shots(), can(at)], [['Món i1 1', 'Món i2 2'], ['done', 'done'], [false, true]]);
});

test('a new item from typed words: the first undo gives up its pictures, the second takes it off the board, and redo brings both back', async () => {
  const at = await open(two());
  const { store } = at;
  await store.makeRequest({ kind: 'new', text: 'gấu trúc' });
  store.undo();
  assert.deepEqual([names(at), frames(at)], [['Món i1 1', 'Món i2 0', 'Gấu trúc 0'], 0]);
  store.undo();
  assert.deepEqual([names(at), can(at)], [['Món i1 1', 'Món i2 0'], [false, true]]);
  store.redo();
  assert.deepEqual([names(at).at(-1), frames(at)], ['Gấu trúc 0', 0]);
  store.redo();
  assert.deepEqual([frames(at), can(at)], [1, [true, false]]);
});

test('asked for, then settled on another picture: undone one after the other, and back again', async () => {
  const at = await open(two());
  const { store, row } = at;
  const now = () => [row('i1')!.variants[0]!.state, at.shots().join()];
  await store.makeRequest(of('i1'));
  store.togglePick(['v1']);
  const seen = [now()];
  for (const step of [store.undo, store.undo, store.redo, store.redo]) { step(); seen.push(now()); }
  assert.deepEqual(seen, [['picked', 'waiting'], ['new', 'waiting'], ['new', 'cancelled'], ['new', 'waiting'], ['picked', 'waiting']]);
});

test('pictures that were given up come all the same: to their item, and not onto what waits at their place by now', async () => {
  const at = await open(two());
  const { store, disk } = at;
  await store.makeRequest(of('i2'));
  const { x, y } = tiles(at).find(({ coming }) => coming)!;
  store.undo();
  await store.makeRequest(of('i2'));
  const waits = () => { const next = tiles(at).find(({ coming }) => coming)!; return [next.x, next.y]; };
  assert.deepEqual(waits(), [x, y], 'the place was free');
  await bring(disk, filesOf(at)[0]!, 'x');
  assert.deepEqual([names(at)[1], at.shots(), covered(at)], ['Món i2 1', ['done', 'waiting'], []]);
  assert.deepEqual(waits(), [x, y]);
  await store.flush();
  assert.deepEqual(disk.boards.get('a')!.layout.places, store.get().open!.layout.places);
});

test('after that there is nothing left to wait for again, but for those that are still missing', async () => {
  const at = await open(two(2));
  const { store, disk } = at;
  store.editItem('i1', { name: 'Gấu' });
  await store.makeRequest(of('i2'));
  store.undo();
  const [first, second] = filesOf(at);
  await bring(disk, first!, 'x');
  assert.deepEqual([names(at)[1], at.shots(), can(at)], ['Món i2 1', ['done', 'cancelled'], [true, true]]);
  store.redo();
  assert.deepEqual([at.shots(), frames(at)], [['done', 'waiting'], 1]);
  store.undo();
  await bring(disk, second!, 'x');
  store.redo();
  assert.deepEqual([names(at), at.shots(), can(at)], [['Gấu 1', 'Món i2 2'], ['done', 'done'], [true, false]]);
});

test('the item was taken off the board as well: its pictures come back with it', async () => {
  const at = await open(two());
  const { store, disk } = at;
  await store.makeRequest({ kind: 'new', text: 'gấu trúc' });
  store.undo(); store.undo();
  await bring(disk, filesOf(at)[0]!, 'x');
  assert.deepEqual([names(at).length, at.shots()], [2, ['done']]);
  store.redo();
  assert.deepEqual([names(at).at(-1), covered(at)], ['Gấu trúc 1', []]);
  store.redo();
  assert.deepEqual([frames(at), can(at)], [0, [true, false]]);
  store.undo();
  assert.equal(names(at).at(-1), 'Gấu trúc 1', 'with a picture it stays');
});

test('somebody else asked at the same time on another machine: the later pictures make way once, and that is saved', async () => {
  const at = await open(two(2));
  const { store, disk } = at;
  await store.makeRequest(of('i2'));
  await store.flush();
  const folder = disk.boards.get('a')!;
  const [mine] = store.get().open!.requests;
  const waits = tiles(at).filter(({ coming }) => coming);
  const theirs: Request = { ...structuredClone(mine!), id: 'R001zzzz', createdAt: '2026-12-23T11:00:00.000Z' };
  theirs.shots = theirs.shots.map((shot, n) => ({ ...shot, file: `R001zzzz-s0${n + 1}.png`, items: ['i3'] }));
  const ids = theirs.shots.map((shot) => pictureId(theirs, shot, 0));
  await outside(disk, () => {
    folder.items.set('i3', item('i3', { rank: 'n9' }));
    folder.requests.set(theirs.id, { request: theirs, text: '' });
    folder.elsewhere.push(theirs.id);
    folder.layout = { ...folder.layout, places: { ...folder.layout.places, ...Object.fromEntries(ids.map((id, n) => [id, [waits[n]!.x + 40, waits[n]!.y]])) } };
  });
  assert.deepEqual([frames(at), covered(at)], [4, []]);
  for (const { id, x, y } of waits) assert.deepEqual(store.get().open!.layout.places[id], [x, y]);
  await store.flush();
  const now = store.get().open!.layout.places;
  assert.deepEqual(folder.layout.places, now);
  // A person lays one of them on the other one: there it stays, also when the files are read again.
  store.place({ [ids[0]!]: [waits[0]!.x + 40, waits[0]!.y + 40] });
  await store.flush();
  await outside(disk, () => { folder.items.set('i1', { ...folder.items.get('i1')!, note: 'gỗ' }); });
  assert.deepEqual([at.row('i1')!.note, store.get().open!.layout.places], ['gỗ', { ...now, [ids[0]!]: [waits[0]!.x + 40, waits[0]!.y + 40] }]);
});

test('each board takes back its own requests', async () => {
  const at = await open(two());
  const { store } = at;
  await store.makeRequest(of('i2'));
  await store.openBoard('b');
  assert.deepEqual(can(at), [false, false]);
  store.undo();
  await store.makeRequest(of('i1'));
  await store.openBoard('a');
  assert.deepEqual([at.shots(), can(at)], [['waiting'], [true, false]]);
  store.undo();
  await store.openBoard('b');
  assert.deepEqual([at.shots(), can(at)], [['waiting'], [true, false]]);
  store.undo();
  assert.deepEqual([at.shots(), can(at)], [['cancelled'], [false, true]]);
});

test('an undo while the request is being written is meant for it, and not for the step before', async () => {
  const at = await open(two());
  const { store, disk } = at;
  let go = () => {};
  store.editItem('i1', { name: 'Gấu' });
  disk.before = (name) => (name.startsWith('saveRequest') ? new Promise<void>((done) => { go = done; }) : undefined);
  const asking = store.makeRequest(of('i2'));
  await settle();
  store.undo();
  disk.before = () => undefined;
  go();
  await asking;
  await settle();
  assert.deepEqual([names(at)[0], at.shots(), at.texts(), can(at)], ['Gấu 1', ['cancelled'], [GIVEN_UP], [true, true]]);
});

test('of two that were asked for in a row an undo takes back the later one, also while only the first one is there', async () => {
  const at = await open(two());
  const { store, disk } = at;
  const first = store.makeRequest(of('i1'));
  let go = () => {};
  disk.before = (name) => (name.startsWith('saveRequest R002') ? new Promise<void>((done) => { go = done; }) : undefined);
  const second = store.makeRequest(of('i2'));
  await first;
  await settle();
  store.undo();
  assert.deepEqual(at.shots(), ['waiting'], 'the first one is not meant');
  disk.before = () => undefined;
  go();
  await second;
  await settle();
  assert.deepEqual(store.get().open!.requests.map(({ shots }) => shots.map(({ state }) => state).join()), ['waiting', 'cancelled']);
});

test('a new item that is taken back while its request is being written: there is no request, and the person hears why', async () => {
  for (const call of ['saveItems', 'saveRequest']) {
    const at = await open(two());
    const { store, disk } = at;
    let go = () => {};
    disk.before = (name) => (name.startsWith(call) ? new Promise<void>((done) => { go = done; }) : undefined);
    const asking = store.makeRequest({ kind: 'new', text: 'gấu trúc' });
    await settle();
    store.undo();
    disk.before = () => undefined;
    go();
    await assert.rejects(asking, { message: 'Món mới vừa được bỏ khỏi board nên chưa tạo yêu cầu nào.' }, call);
    await store.flush();
    assert.deepEqual([names(at).length, frames(at), at.shots().filter((state) => state === 'waiting')], [2, 0, []], call);
    if (call === 'saveItems') assert.equal(disk.boards.get('a')!.requests.size, 0); else assert.match(told(disk), /Không còn ảnh nào phải tạo/);
    store.redo();
    assert.deepEqual([names(at).at(-1), frames(at)], ['Gấu trúc 0', 0], 'the item alone comes back');
  }
});

test('a new item is called by the words that were typed for it, without marks and with the name of a picture; its pictures are asked for in all of them', async () => {
  const at = await open(two());
  const { store, disk } = at;
  const ask: Ask = { kind: 'new', text: 'gấu bông <màu>, nơ như @[v1]', values: { màu: ['đỏ', 'vàng'] } };
  assert.deepEqual([store.planRequest(ask).pictures, store.planRequest(ask).problem], [2, null]);
  await store.makeRequest(ask);
  const { name, note, id } = store.get().open!.items.at(-1)!;
  assert.deepEqual([name, note], ['Gấu bông', 'nơ như Món i1']);
  const shots = store.get().open!.requests[0]!.shots;
  assert.deepEqual(shots.map(({ items, wish, named }) => [items, wish, named]), ['đỏ', 'vàng'].map((colour) => [[id], `gấu bông ${colour}, nơ như @[v1]`, ['v1']]));
  assert.match(told(disk), /gấu bông vàng, nơ như reference image 1\. .*\n/);
  assert.match(told(disk), /`reference_images`: chỉ có `[^`]*\/images\/v1\.png`/);
});
