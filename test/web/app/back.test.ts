/** What an undo brings back while others work on the same board: as somebody left it, and never onto what came to its place meanwhile. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tilesOf } from '../../../src/core/places.ts';
import type { Id, Layout, Spot, Variant } from '../../../src/shared/types.ts';
import { bring, item, open, outside, request, settle, shot, variant, world, type World } from './fake.ts';

type Page = Awaited<ReturnType<typeof open>>;
const states = ({ store }: Page) => store.get().open!.items.flatMap(({ variants }) => variants.map(({ id, state }) => `${id} ${state}`)).join(', ');
const names = ({ store }: Page) => store.get().open!.items.map(({ name }) => name);
const placesOf = ({ store }: Page) => store.get().open!.layout.places;
/** Pairs of frames that cover each other, but for what was turned down. */
const covered = (at: Page) => {
  const all = tilesOf(at.store.get().open!).filter((tile) => tile.variant?.state !== 'rejected');
  return all.flatMap((a, n) => all.slice(n + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} ${b.id}`));
};
/** Another window judges pictures of an item, and moves pictures. */
const judge = (disk: World, id: Id, patch: Record<Id, Partial<Variant>>) => outside(disk, () => {
  const { items } = disk.boards.get('a')!;
  const old = items.get(id)!;
  items.set(id, { ...old, variants: old.variants.map((one) => ({ ...one, ...patch[one.id] })) });
});
const lay = (disk: World, places: Layout['places']) => outside(disk, () => {
  const folder = disk.boards.get('a')!;
  folder.layout = { ...folder.layout, places: { ...folder.layout.places, ...places } };
});
const NOTHING_LEFT = 'Việc đó vừa được đổi ở cửa sổ khác nên không còn gì để hoàn tác.';
const rows = () => world([{
  slug: 'a', items: [item('i1', { variants: [variant('v1'), variant('v2'), variant('v3')] }), item('i2', { variants: [variant('w1'), variant('w2')] }), item('i3')],
  requests: [request('R001', [shot('R001-s01', ['i3'])])],
}]);

test('a picture that another window judged anew since stays as it is', async () => {
  for (const last of [true, false]) {
    const at = await open(rows());
    const { store, disk } = at;
    store.editItem('i2', { name: 'Xe' });
    store.togglePick(['v1']);
    await store.flush();
    await judge(disk, 'i1', { v1: { state: 'rejected', slot: null } });
    store.undo(last);
    assert.match(states(at), /^v1 rejected, v2 new/);
    assert.deepEqual([names(at)[1], at.texts()], last ? ['Xe', [NOTHING_LEFT]] : ['Món i2', []], 'the button names one thing, an undo goes on');
  }
});

test('of the notes that an AI wrote those stay that another window has changed since, and the others go back', async () => {
  for (const last of [true, false]) {
    const at = await open(rows());
    const { store, disk } = at;
    const notes = () => store.get().open!.items.map(({ note }) => note);
    store.editNotes(['i1', 'i2', 'i3'].map((id) => ({ id, note: `AI ${id}` })));
    await store.flush();
    await outside(disk, () => { const { items } = disk.boards.get('a')!; items.set('i2', { ...items.get('i2')!, note: 'của Lan' }); });
    store.undo(last);
    assert.deepEqual(notes(), ['', 'của Lan', '']);
    store.redo();
    assert.deepEqual(notes(), ['AI i1', 'của Lan', 'AI i3']);
  }
});

test('a picture that was given to another item and settled there in another window stays there', async () => {
  const at = await open(rows());
  const { store, disk } = at;
  store.movePictures(['v1', 'v2'], 'i2');
  await store.flush();
  await judge(disk, 'i2', { v1: { state: 'picked', slot: 1 } });
  store.undo();
  assert.equal(states(at), 'v2 new, v3 new, w1 new, w2 new, v1 picked');
  await store.flush();
  await judge(disk, 'i2', { v1: { state: 'new', slot: null } });
  store.redo();
  assert.equal(states(at), 'v3 new, w1 new, w2 new, v1 new, v2 new');
});

test('of several pictures only those that nobody judged since are taken back, and the same when they are done again', async () => {
  const at = await open(rows());
  const { store, disk } = at;
  store.toggleReject(['v1', 'v2', 'w1']);
  await store.flush();
  await judge(disk, 'i1', { v2: { state: 'picked', slot: 1 } });
  store.undo();
  assert.equal(states(at), 'v1 new, v2 picked, v3 new, w1 new, w2 new');
  await store.flush();
  await judge(disk, 'i2', { w1: { state: 'picked', slot: 1 } });
  store.redo();
  assert.equal(states(at), 'v1 rejected, v2 picked, v3 new, w1 picked, w2 new');
});

test('a trade that somebody turned round by now is not traded a third time', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1', { state: 'picked', slot: 1 }), variant('v2')] })] }]));
  at.store.togglePick(['v2']);
  await at.store.flush();
  await judge(at.disk, 'i1', { v1: { state: 'picked', slot: 1 }, v2: { state: 'new', slot: null } });
  at.store.undo();
  assert.deepEqual([states(at), at.store.get().canRedo], ['v1 picked, v2 new', false]);
});

test('a picture that comes back lies where it was, or beside that when something else lies there by now', async () => {
  for (const [away, back] of [
    [(at: Page) => at.store.toggleReject(['v1']), (at: Page) => at.store.undo()], [(at: Page) => at.store.toggleReject(['v1']), (at: Page) => at.store.toggleReject(['v1'])],
    [(at: Page) => at.store.removeItems(['i1']), (at: Page) => at.store.undo()],
  ] as const) {
    const at = await open(rows());
    const before = placesOf(at);
    away(at);
    back(at);
    assert.deepEqual([placesOf(at), covered(at)], [before, []]);
    away(at);
    await at.store.flush();
    const w1: Spot = [before.v1![0], before.v1![1] + 30];
    await lay(at.disk, { w1 });
    back(at);
    const { v1 } = placesOf(at);
    assert.deepEqual([covered(at), placesOf(at)], [[], { ...before, w1, v1 }], 'no other one moves');
    assert.notDeepEqual(v1, before.v1);
    await at.store.flush();
    assert.deepEqual(at.disk.boards.get('a')!.layout.places, placesOf(at), 'and that is saved');
  }
});

test('what a person had laid on something lies there again, only what came since makes it move', async () => {
  const at = await open(rows());
  const { store, disk } = at;
  const { w1, w2 } = placesOf(at) as Record<Id, [number, number]>;
  store.place({ v1: [w1![0] + 20, w1![1] + 20], v2: [w2![0] + 20, w2![1] + 20] });
  const before = placesOf(at);
  for (const away of [() => store.toggleReject(['v1', 'v2']), () => store.removeItems(['i1'])]) {
    away();
    store.undo();
    assert.deepEqual(placesOf(at), before);
    store.redo();
    store.undo();
    assert.deepEqual(placesOf(at), before, 'also the second time');
  }
  store.removeItems(['i1']);
  await store.flush();
  // The one below v2 stays, another one is put where v1 was.
  await lay(disk, { w1: [w1![0] + 5, w1![1] + 5] });
  store.undo();
  assert.deepEqual([placesOf(at).v2, placesOf(at).v3, covered(at)], [before.v2, before.v3, ['v2 w2']]);
});

test('several come back at once, with one that is still to come: all of them can be seen', async () => {
  const disk = rows();
  disk.boards.get('a')!.requests.set('R002', { text: '', request: request('R002', [shot('R002-s01', ['i1'])]) });
  const at = await open(disk);
  const { store } = at;
  const before = placesOf(at);
  const own = tilesOf(store.get().open!).filter((tile) => tile.item.id === 'i1').map(({ id }) => id);
  store.removeItems(['i1']);
  await store.flush();
  const [, second, , last] = own.map((id) => before[id]!);
  await lay(disk, { w1: second!, w2: last! });
  store.undo();
  const now = placesOf(at);
  assert.deepEqual([own.length, covered(at), own.filter((id) => String(now[id]) === String(before[id]))], [4, [], [own[0], own[2]]], 'two of them could stay');
  // Its picture comes where its place is now.
  const waits = now[own[3]!];
  await bring(disk, 'R002-s01.png', 'x');
  assert.deepEqual([placesOf(at)[own[3]!], at.row('i1')!.variants.length, covered(at)], [waits, 4, []]);
});

test('a place that nobody waited at any more was free: a picture that comes there after all counts as new', async () => {
  const at = await open(rows());
  const { store, disk } = at;
  store.setBoard({ variants: 1 });
  await store.makeRequest({ kind: 'items', items: ['i3'] });
  const [made] = store.get().open!.requests.slice(-1);
  store.undo();
  await store.dropPictures('i3', [new File(['own'], 'own.png')]);
  const [own] = at.row('i3')!.variants;
  store.toggleReject([own!.id]);
  await bring(disk, made!.shots[0]!.file, 'x');
  const came = at.row('i3')!.variants.at(-1)!.id;
  const { [came]: spot } = placesOf(at);
  store.undo();
  assert.deepEqual([covered(at), placesOf(at)[came], at.row('i3')!.variants.map(({ state }) => state)], [[], spot, ['new', 'new']]);
});

test('both windows see the same afterwards, and nothing moves any more', async () => {
  const disk = rows();
  const [an, binh] = [await open(disk), await open(disk)];
  const calm = async () => { for (let n = 0; n < 4; n++) { disk.tell(); await settle(); await Promise.all([an.store.flush(), binh.store.flush()]); } };
  const { v1 } = placesOf(an);
  an.store.toggleReject(['v1']);
  await calm();
  binh.store.place({ w1: v1! });
  await calm();
  an.store.undo();
  const now = placesOf(an);
  await calm();
  assert.deepEqual([placesOf(an), placesOf(binh), disk.boards.get('a')!.layout.places, covered(binh)], [now, now, now, []]);
});
