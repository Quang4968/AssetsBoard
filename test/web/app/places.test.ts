/** Where the pictures lie on the canvas: finding places, moving, and what two windows make of it. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { tilesOf } from '../../../src/core/places.ts';
import type { Layout } from '../../../src/shared/types.ts';
import { bring, item, open, outside, reader, request, settle, shot, variant, world, type World } from './fake.ts';

let clock = 0;
beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); mock.method(performance, 'now', () => clock); });
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });
const pass = async (ms: number) => { clock += ms; mock.timers.tick(ms); await settle(); };

type Page = Awaited<ReturnType<typeof open>>;
const placesOf = ({ store }: Page) => store.get().open!.layout.places;
const saved = (disk: World) => disk.boards.get('a')!.layout.places;
const can = ({ store }: Page) => [store.get().canUndo, store.get().canRedo];
const writes = (disk: World) => disk.log.filter((call) => /^(save|delete|put)/.test(call));
/** Two items with two pictures each, and a request for one more of each. `places`: those the file knows, otherwise all. */
const board = (places?: Layout['places']) => world([{
  slug: 'a', items: ['i1', 'i2'].map((id) => item(id, { wanted: 2, variants: [variant(`${id}a`), variant(`${id}b`)] })),
  requests: [request('R001', [shot('R001-s01', ['i1', 'i2'])])], places,
}]);
/** Each window hears what the other one did, until nothing moves any more. */
const calm = async (disk: World) => { for (let n = 0; n < 5; n++) { disk.tell(); await pass(400); } };
/** What each window shows, and what the file holds. */
const everywhere = (disk: World, ...pages: Page[]) => [...pages.map(placesOf), saved(disk)];
const overlapping = (at: Page) => {
  const all = tilesOf(at.store.get().open!);
  return all.flatMap((a, n) => all.slice(n + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} ${b.id}`));
};

test('a board without places: every picture gets one, also those to come, and that is saved once', async () => {
  const disk = board({});
  const at = await open(disk);
  assert.deepEqual([Object.keys(placesOf(at)).length, overlapping(at)], [6, []]);
  assert.deepEqual([saved(disk), can(at)], [{}, [false, false]], 'it is no step');
  await pass(400);
  assert.deepEqual([writes(disk), saved(disk)], [['saveLayout a'], placesOf(at)]);
  await pass(60_000);
  assert.equal(writes(disk).length, 1);
  const again = await open(disk);
  await pass(60_000);
  assert.deepEqual([writes(disk), placesOf(again)], [[], saved(disk)]);
});

test('moved pictures are saved after the pause, in the file of the layout alone; undo and redo bring them back and forth', async () => {
  const disk = board();
  const at = await open(disk);
  const { store } = at;
  const before = placesOf(at);
  store.place({ i1a: [1000.4, -20.6], gone: [1, 1] });
  store.place({ i1a: [1000, -21] });
  assert.deepEqual([placesOf(at), can(at)], [{ ...before, i1a: [1000, -21] }, [true, false]], 'whole px, and to where it lies already is no step');
  store.place({ i1a: [0, 900], i2b: [200, 900] });
  await pass(399);
  assert.deepEqual(writes(disk), []);
  await pass(1);
  assert.deepEqual([writes(disk), saved(disk)], [['saveLayout a'], { ...before, i1a: [0, 900], i2b: [200, 900] }]);
  store.undo();
  assert.deepEqual(placesOf(at), { ...before, i1a: [1000, -21] });
  store.undo();
  assert.deepEqual([placesOf(at), can(at)], [before, [false, true]]);
  store.redo(); store.redo();
  await store.flush();
  assert.deepEqual([saved(disk).i1a, saved(disk).i2b, can(at)], [[0, 900], [200, 900], [true, false]]);
  // Only the places: no other object is another one now.
  const { items, board: settings } = store.get().open!;
  store.place({ i1a: [1, 1] });
  assert.deepEqual([store.get().open!.items === items, store.get().open!.board === settings], [true, true]);
});

test('small moves that follow each other are one step, a pause or other pictures make another', async () => {
  const at = await open(board());
  const { store } = at;
  const { i1a: [x, y] } = placesOf(at) as { i1a: [number, number] };
  const nudge = (dx: number, dy = 0, ...ids: string[]) => {
    const places = placesOf(at);
    store.place(Object.fromEntries((ids.length ? ids : ['i1a']).map((id) => [id, [places[id]![0] + dx, places[id]![1] + dy]])), true);
  };
  for (let n = 0; n < 5; n++) { nudge(1); clock += 600; }
  nudge(0, 10);
  assert.deepEqual(placesOf(at).i1a, [x + 5, y + 10]);
  clock += 701;
  nudge(1);
  nudge(1, 0, 'i1a', 'i1b');
  assert.deepEqual(placesOf(at).i1a, [x + 7, y + 10]);
  store.undo();
  assert.deepEqual(placesOf(at).i1a, [x + 6, y + 10], 'two pictures are another step than one');
  store.undo();
  assert.deepEqual(placesOf(at).i1a, [x + 5, y + 10], 'and so is one after a pause');
  store.undo();
  assert.deepEqual([placesOf(at).i1a, can(at)], [[x, y], [false, true]]);
  store.redo();
  assert.deepEqual(placesOf(at).i1a, [x + 5, y + 10]);
  // A drag stands alone, whatever comes right before or after it.
  nudge(1);
  store.place({ i1a: [500, 500] });
  nudge(1);
  store.undo();
  assert.deepEqual(placesOf(at).i1a, [500, 500]);
  store.undo();
  assert.deepEqual(placesOf(at).i1a, [x + 6, y + 10]);
});

test('there and back again in small moves leaves no step', async () => {
  const at = await open(board());
  const { i1a: [x, y] } = placesOf(at) as { i1a: [number, number] };
  for (const to of [x + 1, x + 2, x + 1, x]) at.store.place({ i1a: [to, y] }, true);
  assert.deepEqual(can(at), [false, false]);
  at.store.editItem('i1', { name: 'Gấu' });
  for (const to of [x + 1, x]) at.store.place({ i1a: [to, y] }, true);
  at.store.undo();
  assert.deepEqual([at.row('i1')!.name, can(at)], ['Món i1', [false, true]]);
});

test('pictures dropped at a point lie there side by side, without one beside the others of their item', async () => {
  const disk = board();
  const at = await open(disk);
  const files = (...names: string[]) => names.map((name) => new File([name], `${name}.png`));
  const before = Object.keys(placesOf(at));
  const fresh = () => at.row('i1')!.variants.filter(({ id }) => !before.includes(id)).map(({ id }) => placesOf(at)[id]!);
  await at.store.dropPictures('i1', files('một', 'hai'), [700.6, 1200.2]);
  const [[x1, y1], [x2, y2]] = fresh() as [[number, number], [number, number]];
  assert.deepEqual([x1, y1, y2], [701, 1200, 1200]);
  assert.ok(x2 > x1 + 160 && x2 < x1 + 200, `${x2}`);
  assert.deepEqual([overlapping(at), saved(disk)], [[], placesOf(at)]);
  at.store.undo();
  assert.deepEqual([fresh(), can(at)], [[], [false, true]]);
  at.store.redo();
  assert.deepEqual(fresh(), [[x1, y1], [x2, y2]], 'back where they were');
  await at.store.dropPictures('i1', files('ba'));
  assert.deepEqual([fresh().length, overlapping(at)], [3, []]);
});

test('a picture takes the place that was kept for it, stays chosen, and stands at the same place in the other window', async () => {
  const disk = board();
  const pages = [await open(disk), await open(disk)] as const;
  const [an, binh] = pages;
  const { request: id } = await an.store.makeRequest({ kind: 'again', pictures: ['i1a'], wish: 'màu đỏ', together: false });
  const waiting = tilesOf(an.store.get().open!).filter(({ coming }) => coming?.request.id === id).map((tile) => tile.id);
  assert.equal(waiting.length, 3);
  await calm(disk);
  const [first] = waiting;
  an.store.setView({ chosen: waiting });
  binh.store.setView({ chosen: [first!] });
  an.store.place({ [first!]: [-900, -900] });
  await calm(disk);
  assert.deepEqual(everywhere(disk, ...pages), Array(3).fill(placesOf(an)));
  assert.deepEqual([placesOf(binh)[first!], overlapping(binh)], [[-900, -900], []]);
  for (const n of [1, 2, 3]) await bring(disk, `${id}-s0${n}.png`, 'x');
  await calm(disk);
  for (const page of pages) {
    const came = tilesOf(page.store.get().open!).filter((tile) => waiting.includes(tile.id));
    assert.deepEqual(came.map(({ variant: picture, from }) => [picture?.requestId, from]), Array(3).fill([id, ['i1a']]));
    assert.deepEqual([came[0]!.x, came[0]!.y], [-900, -900]);
  }
  assert.deepEqual([an.store.get().view.chosen, binh.store.get().view.chosen], [waiting, [first]]);
  assert.deepEqual(everywhere(disk, ...pages), Array(3).fill(placesOf(an)));
});

test('two windows move different pictures at the same time: both stay moved. The same one lies at one place in both', async () => {
  const disk = board();
  const pages = [await open(disk), await open(disk)] as const;
  const [an, binh] = pages;
  const before = placesOf(an);
  an.store.place({ i1a: [1000, 1000] });
  binh.store.place({ i2a: [-1000, 1000], i2b: [-1000, 1300] });
  await calm(disk);
  assert.deepEqual(everywhere(disk, ...pages), Array(3).fill({ ...before, i1a: [1000, 1000], i2a: [-1000, 1000], i2b: [-1000, 1300] }));
  an.store.place({ i1a: [5, 5], i1b: [300, 5] });
  binh.store.place({ i1a: [7, 7] });
  await calm(disk);
  const [, , files] = everywhere(disk, ...pages);
  assert.deepEqual(everywhere(disk, ...pages), Array(3).fill(files));
  assert.ok([5, 7].includes(files!.i1a![0]) && files!.i1b![0] === 300);
  assert.deepEqual(pages.flatMap(({ texts }) => texts()), []);
  // Each takes back only what it did itself.
  binh.store.undo();
  binh.store.undo();
  await calm(disk);
  assert.deepEqual([saved(disk).i2a, saved(disk).i1b], [before.i2a, [300, 5]]);
});

test('a window that may only look finds places for itself, takes over those of the other one, and writes nothing', async () => {
  const disk = board({});
  const looks = await open(reader(disk));
  const found = placesOf(looks);
  await pass(60_000);
  assert.deepEqual([Object.keys(found).length, writes(disk), saved(disk), looks.texts()], [6, [], {}, []]);
  assert.equal(looks.frame.posted.some((message) => message.type === 'dirty' && message.dirty), false, 'nothing here is unsaved');
  looks.store.place({ i1a: [1, 1] });
  assert.deepEqual([placesOf(looks), looks.texts().length], [found, 1]);
  const at = await open(disk);
  at.store.place({ i1a: [1000, 1000], i2b: [-1000, -1000] });
  await calm(disk);
  assert.deepEqual([placesOf(looks), placesOf(looks).i1a], [placesOf(at), [1000, 1000]]);
  assert.deepEqual(writes(disk), ['saveLayout a']);
});

test('a window that gets the pen saves the places it had only found for itself', async () => {
  const disk = board({});
  disk.writer = false;
  const at = await open(disk);
  await pass(60_000);
  assert.deepEqual([writes(disk), saved(disk)], [[], {}]);
  disk.writer = true;
  disk.emit({ type: 'writer', writer: true });
  await pass(400);
  assert.deepEqual([writes(disk), saved(disk)], [['saveLayout a'], placesOf(at)]);
});

test('what the person puts somewhere stays there, also when the other window found a place for it first', async () => {
  const disk = board();
  const pages = [await open(disk), await open(disk)] as const;
  const [an, binh] = pages;
  await an.store.makeRequest({ kind: 'items', items: ['i1'] });
  const [first] = tilesOf(an.store.get().open!).filter(({ coming }) => coming && coming.request.id !== 'R001').map(({ id }) => id);
  // The other window hears of the request before its places are saved here, and is faster.
  disk.tell();
  await settle();
  assert.ok(saved(disk)[first!], 'the other window has found places');
  an.store.place({ [first!]: [2000, 2000] });
  await calm(disk);
  assert.deepEqual(everywhere(disk, ...pages).map((places) => places[first!]), Array(3).fill([2000, 2000]));

  // The same with a picture that is put down at a point, when the other window reads the board before the file of the layout is written.
  let answer = () => {};
  disk.after = (call) => (call.startsWith('saveItems') ? new Promise<void>((done) => { answer = done; }) : undefined);
  const dropping = an.store.dropPictures('i2', [new File(['ảnh'], 'a.png')], [3000, 3000]);
  await settle();
  await pass(400);
  disk.after = () => undefined;
  const dropped = an.row('i2')!.variants.at(-1)!.id;
  disk.tell();
  await settle();
  assert.ok(saved(disk)[dropped], 'and is faster once more');
  answer();
  await dropping;
  await calm(disk);
  assert.deepEqual(everywhere(disk, ...pages).map((places) => places[dropped]), Array(3).fill([3000, 3000]));
  assert.deepEqual(binh.row('i2')!.variants.at(-1)!.id, dropped);
});

test('an item that is removed and brought back finds its pictures where they were', async () => {
  const disk = board();
  const at = await open(disk);
  at.store.place({ i1a: [900, 900] });
  const before = placesOf(at);
  at.store.removeItems(['i1']);
  await at.store.flush();
  assert.deepEqual(saved(disk), before, 'the file keeps their places');
  at.store.undo();
  await at.store.flush();
  assert.deepEqual([placesOf(at), saved(disk), overlapping(at)], [before, before, []]);
});

test('a file of the layout that went away or fell back takes no place from the pictures that are shown', async () => {
  const disk = board();
  const at = await open(disk);
  at.store.place({ i1a: [900, 900] });
  await at.store.flush();
  const before = placesOf(at);
  const folder = disk.boards.get('a')!;
  for (const places of [{}, { i1a: [1, 1] }] as Layout['places'][]) {
    await outside(disk, () => { folder.layout = { ...folder.layout, places }; });
    assert.deepEqual(placesOf(at), { ...before, ...places });
    await calm(disk);
    assert.deepEqual(saved(disk), placesOf(at));
  }
});
