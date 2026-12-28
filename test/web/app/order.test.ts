/** Two windows on a board that is kept in order: each puts everything in order around what it has asked for, and takes it back. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { arrange } from '../../../src/core/arrange.ts';
import { meets } from '../../../src/core/box.ts';
import { framed, tilesOf } from '../../../src/core/places.ts';
import type { Id } from '../../../src/shared/types.ts';
import { bring, item, open, outside, settle, variant, world, type World } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });
const pass = async (ms: number) => { mock.timers.tick(ms); await settle(); };
/** Each window hears what the other one did, until nothing moves any more. */
const calm = async (disk: World) => { for (let n = 0; n < 5; n++) { disk.tell(); await pass(400); } };

type Page = Awaited<ReturnType<typeof open>>;
const placesOf = ({ store }: Page) => store.get().open!.layout.places;
const saved = (disk: World) => disk.boards.get('a')!.layout.places;
const board = (variants = 2) => world([{ slug: 'a', items: ['i1', 'i2', 'i3', 'i4', 'i5', 'i6'].map((id) => item(id, { wanted: 9, variants: [variant(`${id}a`), variant(`${id}b`)] })), board: { variants } }]);
const overlapping = (at: Page) => { const all = tilesOf(at.store.get().open!); return all.flatMap((a, n) => all.slice(n + 1).filter((b) => meets(a, b)).map((b) => `${a.id} ${b.id}`)); };
/** Asks for new versions, and everything makes room for them as on the canvas. */
async function ask({ store }: Page, picture: Id): Promise<void> {
  const { request } = await store.makeRequest({ kind: 'again', pictures: [picture], wish: 'nơ', together: false });
  store.placeAround(Object.fromEntries(arrange('item', tilesOf(store.get().open!).map((tile) => ({ ...framed(tile), isNew: tile.coming?.request.id === request })), true, true)));
}

test('both ask at the same moment: both show the same, nothing lies on anything, and then nobody saves any more', async () => {
  for (const [one, other] of [['i1a', 'i4a'], ['i4a', 'i1a'], ['i2b', 'i2a'], ['i6a', 'i3b']] as const) {
    const disk = board(3);
    const [first, second] = [await open(disk), await open(disk)];
    await Promise.all([ask(first, one), ask(second, other)]);
    await calm(disk);
    assert.deepEqual([placesOf(first), placesOf(second), overlapping(first)], [saved(disk), saved(disk), []], `${one} and ${other}`);
    const { length } = disk.log.filter((call) => call.startsWith('saveLayout'));
    assert.ok(length < 6, `${length} times`);
    await calm(disk);
    assert.equal(disk.log.filter((call) => call.startsWith('saveLayout')).length, length);
  }
});

test('one window takes its request back after the other one has asked as well: nothing comes to lie on anything, and the other request stays', async () => {
  for (const [one, other] of [['i1a', 'i4a'], ['i4a', 'i1a'], ['i2b', 'i2a'], ['i3a', 'i2b'], ['i6a', 'i3b']] as const) {
    const disk = board(3);
    const [first, second] = [await open(disk), await open(disk)];
    first.store.place({ i5a: [2400, 100], i1b: [-700, 900] });
    await calm(disk);
    await ask(first, one);
    await calm(disk);
    await ask(second, other);
    await calm(disk);
    first.store.undo();
    await calm(disk);
    assert.deepEqual([overlapping(first), placesOf(second), first.shots()], [[], placesOf(first), [...Array(3).fill('cancelled'), ...Array(3).fill('waiting')]], `${one}, then ${other}`);
  }
});

test('when its pictures are here and the other window has put everything in order since, an undo says so and leaves the step before alone', async () => {
  const disk = board(1);
  const [first, second] = [await open(disk), await open(disk)];
  const { store } = first;
  store.editItem('i6', { name: 'Gấu' });
  store.place({ i6b: [3000, 0] });
  await ask(first, 'i1a');
  await calm(disk);
  await bring(disk, store.get().open!.requests[0]!.shots[0]!.file, 'x');
  await calm(disk);
  second.store.place(Object.fromEntries(Object.keys(placesOf(second)).map((id, n) => [id, [n * 200, 5000]])));
  await calm(disk);
  const before = placesOf(first);
  store.undo();
  assert.deepEqual([placesOf(first), first.texts().at(-1), first.row('i6')!.name], [before, 'Việc đó vừa được đổi ở cửa sổ khác nên không còn gì để hoàn tác.', 'Gấu']);
});

test('while a picture is being added an undo means it, also when pictures that were asked for before have just been put in order', async () => {
  const disk = board(1);
  const at = await open(disk);
  const go = new Map<string, () => void>();
  disk.before = (call) => (/^(saveRequest|putPicture thumbs)/.test(call) ? new Promise<void>((done) => { go.set(call.split(' ')[0]!, done); }) : undefined);
  const asking = ask(at, 'i1a');
  await settle();
  const adding = at.store.dropPictures('i4', [new File(['một'], 'một.png')]);
  await settle();
  go.get('saveRequest')!();
  await asking;
  disk.before = () => undefined;
  at.store.undo();
  await settle();
  go.get('putPicture')!();
  await adding;
  assert.deepEqual([at.shots(), at.row('i4')!.variants.length], [['waiting'], 2]);
});

test('a board that was put in order here and whose places cannot be read when it is opened again: once they can, they are as somebody else has left them', async () => {
  const disk = world([{ slug: 'a', items: ['i1', 'i2'].map((id) => item(id, { variants: [variant(`${id}a`)] })), board: { variants: 1 } }, { slug: 'b' }]);
  const at = await open(disk);
  await ask(at, 'i1a');
  await at.store.openBoard('b');
  const folder = disk.boards.get('a')!;
  const places = Object.fromEntries(Object.keys(folder.layout.places).map((id, n) => [id, [n * 500, 5000]] as [Id, [number, number]]));
  folder.layout = { ...folder.layout, places };
  disk.torn.add('boards/a/layout');
  disk.log.length = 0;
  await at.store.openBoard('a');
  await calm(disk);
  assert.deepEqual([disk.log.filter((call) => call.startsWith('save')), at.texts()], [[], []]);
  disk.torn.clear();
  await outside(disk, () => {});
  await calm(disk);
  assert.deepEqual([placesOf(at), saved(disk)], [places, places]);
});
