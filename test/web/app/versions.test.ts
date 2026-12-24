/** What a person makes out of one picture by hand: parts cut out of it, versions that were touched up, outlined parts and single files. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tilesOf } from '../../../src/core/places.ts';
import type { Id, Item, Pixels, Variant } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { insideOf } from '../../../src/core/ids.ts';
import { deskOn } from './desk.ts';
import { item, open, outside, reader, settle, style, variant, world, type World } from './fake.ts';

type Page = Awaited<ReturnType<typeof open>>;
const FRAME = { left: 1, top: 2, right: 31, bottom: 22 };
const pixels = (text: string): Pixels => ({ data: new Uint8ClampedArray(new TextEncoder().encode(text)), width: text.length, height: 1 });
const picked = (id: Id, slot = 1) => variant(id, { state: 'picked', slot });

/** Two boards. Every picture of the first one holds its own id. */
function board(...items: Item[]): World {
  const disk = world([{ slug: 'a', items }, { slug: 'b' }], [style('mem', { refs: ['r.png'] })]);
  for (const { variants } of items) for (const { id, file } of variants) disk.boards.get('a')!.pictures.set(`images/${file}`, new Blob([id]));
  return disk;
}
const one = (state: Partial<Variant> = {}) => board(item('i1', { variants: [variant('v1', state)] }), item('i2', { note: 'gỗ' }));
/** What each picture of the item is. New ones have a name by chance: they are called after the picture they were made from. */
const now = ({ row }: Pick<Page, 'row'>, id = 'i1') =>
  row(id)!.variants.map(({ id: own, state, slot, parent }) => `${parent ? `from ${parent}` : own} ${state}${slot ? ` ${slot}` : ''}`).join(', ');
const saved = (disk: World, id = 'i1') => disk.boards.get('a')!.items.get(id)!.variants;
const can = ({ store }: Page) => [store.get().canUndo, store.get().canRedo];
/** Pictures stay on their way to the disk until `go`. */
function hold(disk: World, what = 'putPicture images') {
  const way: (() => void)[] = [];
  disk.before = (call) => (call.startsWith(what) ? new Promise<void>((done) => { way.push(done); }) : undefined);
  return { count: () => way.length, go: async () => { way.shift()!(); await settle(); } };
}
const overlapping = ({ store }: Page) => {
  const all = tilesOf(store.get().open!);
  return all.flatMap((a, n) => all.slice(n + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} ${b.id}`));
};

test('a part that is cut out lies beside the picture as a version of its own, settled or not the picture stays as it is', async () => {
  for (const state of [{}, { state: 'picked', slot: 1 }] as Partial<Variant>[]) {
    const at = await open(one(state));
    const { store, disk, row } = at;
    const was = row('i1')!.variants[0]!;
    const id = await store.cropPicture('v1', FRAME);
    const [first, made] = row('i1')!.variants;
    assert.deepEqual([first, made!.id, made!.width, made!.height, now(at)], [was, id, 30, 20, `${state.slot ? 'v1 picked 1' : 'v1 new'}, from v1 new`]);
    const { pictures } = disk.boards.get('a')!;
    assert.deepEqual([await pictures.get(`images/${id}.png`)!.text(), pictures.has(`thumbs/${id}.png`)], ['v1 1,2,31,22', true]);
    assert.deepEqual([saved(disk), overlapping(at)], [row('i1')!.variants, []]);
    store.undo();
    assert.deepEqual([row('i1')!.variants, can(at)], [[was], [false, true]]);
    store.redo();
    assert.deepEqual(row('i1')!.variants, [was, made]);
    await store.flush();
    assert.deepEqual(saved(disk), [was, made]);
  }
});

test('what was touched up takes the place of a settled picture with its number, and an undo gives it back', async () => {
  const several = () => board(item('i1', { wanted: 3, variants: [picked('v1'), picked('v2', 2), variant('v3')] }));
  for (const [disk, from, before, after] of [
    [one({ state: 'picked', slot: 1 }), 'v1', 'v1 picked 1', 'v1 new, from v1 picked 1'], [one(), 'v1', 'v1 new', 'v1 new, from v1 new'],
    [one({ state: 'rejected' }), 'v1', 'v1 rejected', 'v1 rejected, from v1 new'],
    [several(), 'v2', 'v1 picked 1, v2 picked 2, v3 new', 'v1 picked 1, v2 new, v3 new, from v2 picked 2'],
    [several(), 'v3', 'v1 picked 1, v2 picked 2, v3 new', 'v1 picked 1, v2 picked 2, v3 new, from v3 new'],
  ] as const) {
    const at = await open(disk);
    const id = await at.store.addTouchedUp(from, pixels('sửa'), true);
    assert.deepEqual([now(at), await disk.boards.get('a')!.pictures.get(`images/${id}.png`)!.text()], [after, 'sửa trimmed']);
    for (const [step, says] of [['undo', before], ['redo', after], ['undo', before]] as const) { at.store[step](); assert.equal(now(at), says, step); }
    await at.store.flush();
    assert.equal(now({ row: () => ({ ...item('i1'), variants: saved(disk) }) }), before);
  }
  const at = await open(one({ state: 'picked', slot: 1 }));
  await at.store.addTouchedUp('v1', pixels('sửa'), false);
  assert.equal(now(at), 'v1 picked 1, from v1 new', 'beside it, not instead');
});

test('an undo while a version is on its way is meant for that one', async () => {
  const at = await open(one());
  const { store, disk } = at;
  store.editItem('i2', { note: 'sắt' });
  const way = hold(disk);
  const cutting = store.cropPicture('v1', FRAME);
  await settle();
  store.undo();
  assert.equal(at.row('i2')!.note, 'sắt');
  await way.go();
  await cutting;
  assert.deepEqual([now(at), at.row('i2')!.note, can(at)], ['v1 new', 'sắt', [true, true]]);
  store.redo();
  assert.equal(now(at), 'v1 new, from v1 new');
});

test('two at once lie side by side, and an undo takes back the one that was begun last, also while it is still on its way', async () => {
  const at = await open(one());
  const { store, disk, row } = at;
  const [first, second] = await Promise.all([store.cropPicture('v1', FRAME), store.addTouchedUp('v1', pixels('sửa'), true)]);
  const ids = () => row('i1')!.variants.map(({ id }) => id);
  assert.deepEqual([ids(), overlapping(at)], [['v1', first, second], []]);
  store.undo();
  assert.deepEqual(ids(), ['v1', first]);
  store.undo();
  assert.deepEqual(ids(), ['v1']);
  store.redo();
  store.redo();
  assert.deepEqual(ids(), ['v1', first, second]);

  const way = hold(disk);
  const both = [store.cropPicture('v1', FRAME), store.cropPicture('v1', FRAME)];
  await settle();
  await way.go();
  assert.equal(row('i1')!.variants.length, 4, 'the first one is there');
  store.undo();
  assert.equal(row('i1')!.variants.length, 4);
  await way.go();
  const [third] = await Promise.all(both);
  assert.deepEqual([ids(), can(at)], [['v1', first, second, third], [true, true]]);
});

test('a file that cannot be written brings no version and says why, and the next one comes', async () => {
  for (const folder of ['images', 'thumbs']) {
    const at = await open(one());
    const { store, disk, texts } = at;
    const before = store.get().open;
    disk.before = (call) => { if (call.startsWith(`putPicture ${folder}`)) throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
    const why = { name: 'ApiError', message: 'Ổ đĩa đã đầy.' };
    await Promise.all([assert.rejects(store.cropPicture('v1', FRAME), why), assert.rejects(store.addTouchedUp('v1', pixels('sửa'), true), why)]);
    // An outlined part has no small file.
    if (folder === 'images') await assert.rejects(store.keepArea(pixels('viền'), pixels('trong')), why);
    assert.deepEqual([store.get().open, can(at), texts()], [before, [false, false], []]);
    disk.before = () => undefined;
    await store.cropPicture('v1', FRAME);
    assert.equal(now(at), 'v1 new, from v1 new');
  }
});

test('another board is opened only once the new version is on the disk, and an undo there leaves it alone', async () => {
  for (const make of [(at: Page) => at.store.cropPicture('v1', FRAME), (at: Page) => at.store.addTouchedUp('v1', pixels('sửa'), true), (at: Page) => at.store.keepArea(pixels('viền'), pixels('trong'))]) {
    const at = await open(one({ state: 'picked', slot: 1 }), { start: { board: 'a' } });
    const { store, disk } = at;
    const way = hold(disk);
    const making = make(at);
    await settle();
    const opening = store.openBoard('b');
    await settle();
    assert.equal(store.get().open!.slug, 'a');
    while (way.count()) await way.go();
    const made = await making;
    await opening;
    const { pictures } = disk.boards.get('a')!;
    assert.deepEqual([store.get().open!.slug, can(at)], ['b', [false, false]]);
    if (made.endsWith('.png')) assert.ok(pictures.has(`images/${made}`) && pictures.has(`images/${insideOf(made)}`));
    else assert.equal(saved(disk).at(-1)!.id, made);
    store.undo();
    await store.flush();
    assert.equal(saved(disk).length, made.endsWith('.png') ? 1 : 2);
  }
});

test('a picture that another window takes away meanwhile gets no version, and the person is told', async () => {
  const at = await open(one());
  const way = hold(at.disk);
  const making = assert.rejects(at.store.cropPicture('v1', FRAME), { name: 'ApiError', message: /^Ảnh này không còn trên board/ });
  await settle();
  await outside(at.disk, () => { at.disk.boards.get('a')!.items.delete('i1'); });
  await way.go();
  await making;
  assert.deepEqual([at.store.get().open!.items.map(({ id }) => id), can(at)], [['i2'], [false, false]]);
  for (const call of [at.store.openPicture('v1'), at.store.savePngs(['v1'])]) await assert.rejects(call, { message: /không còn trên board/ });
});

test('when another window begins to write meanwhile, the person is told that, and nothing is changed', async () => {
  const at = await open(one());
  const way = hold(at.disk, 'putPicture thumbs');
  at.disk.after = (call) => { if (call.startsWith('putPicture thumbs')) at.disk.emit({ type: 'writer', writer: false }); };
  const making = assert.rejects(at.store.cropPicture('v1', FRAME), { message: /chỉ xem được/ });
  await settle();
  await way.go();
  await making;
  assert.deepEqual([now(at), at.texts().length], ['v1 new', 1]);
});

test('an outlined part is two files, whole and with names that belong together, and is no step', async () => {
  const at = await open(one());
  const file = await at.store.keepArea(pixels('viền'), pixels('trong'));
  const { pictures } = at.disk.boards.get('a')!;
  assert.match(file, /^vung-[a-z0-9]+\.png$/);
  assert.deepEqual([await pictures.get(`images/${file}`)!.text(), await pictures.get(`images/${insideOf(file)}`)!.text(), can(at)], ['viền whole', 'trong whole', [false, false]]);
});

test('the pixels of a picture and of a reference come as they are, also where the board may only be looked at', async () => {
  const disk = one();
  disk.refs.set('mem/r.png', new Blob(['ref']));
  const api = disk.api;
  disk.api = () => ({ ...api(), refUrl: (id, file) => URL.createObjectURL(disk.refs.get(`${id}/${file}`)!) });
  const { store } = await open(reader(disk));
  const read = async (picture: Promise<Pixels>) => new TextDecoder().decode((await picture).data);
  assert.deepEqual([await read(store.openPicture('v1')), await read(store.openRef('mem', 'r.png'))], ['v1', 'ref']);
  for (const call of [store.cropPicture('v1', FRAME), store.addTouchedUp('v1', pixels('sửa'), true), store.keepArea(pixels('a'), pixels('b')), store.savePngs(['v1'])]) {
    await assert.rejects(call, { message: /chỉ xem được/ });
  }
  disk.boards.get('a')!.pictures.clear();
  await assert.rejects(store.openPicture('v1'), { name: 'ApiError' });
});

const names = (disk: World) => [...disk.singles.keys()].map((path) => path.replace('asset-board/png/a/', ''));

test('single files are called after their item and version; items of one name have their code or place with it', async () => {
  const disk = board(
    item('i1', { name: 'Gấu bông', code: '501', variants: [variant('v1'), variant('v2')] }), item('i2', { name: 'gấu bống', code: '502', variants: [variant('v3')] }),
    item('i3', { name: 'Gấu Bông', code: '', variants: [variant('v4')] }), item('i4', { name: 'Đèn', variants: [variant('v5'), variant('v6')] }),
    item('i5', { name: ' ', code: 'M 7', variants: [variant('v7')] }), item('i6', { name: '', code: '', variants: [variant('v8')] }),
  );
  const { store } = await open(disk);
  const files = ['gau-bong-501-2.png', 'gau-bong-502-1.png', 'gau-bong-mon-3-1.png', 'den-2.png', 'm-7-1.png', 'mon-6-1.png'];
  assert.deepEqual(await store.savePngs(['v2', 'v3', 'v4', 'v6', 'v7', 'v8', 'v2', 'gone']), { folder: 'asset-board/png/a', files });
  assert.deepEqual([names(disk).sort(), disk.singles.get('asset-board/png/a/den-2.png')], [files.toSorted(), 'v6']);
  assert.deepEqual([(await store.savePngs(['v6'])).files, names(disk).length], [['den-2.png'], 6], 'saved again it is the same file');
});

test('a hundred files are saved three at a time; one that fails is named and the rest is there, also when the person goes on to another board', async () => {
  const disk = board(item('i1', { name: 'Xe', variants: Array.from({ length: 100 }, (_, n) => variant(`v${n + 1}`)) }));
  const at = await open(disk);
  const { store, texts } = at;
  let [busy, most] = [0, 0];
  disk.before = async (call) => {
    if (!call.startsWith('savePng')) return;
    most = Math.max(most, ++busy);
    await settle(1);
    busy--;
    if (/ xe-(7|8|50|51|52)\.png$/.test(call)) throw new ApiError(500, /-5\d/.test(call) ? 'Ổ đĩa đã đầy.' : 'Không thấy ảnh này nữa.');
  };
  const steps = new Set<string>();
  store.subscribe(({ working }) => { if (working) steps.add(working); });
  const saving = store.savePngs(Array.from({ length: 100 }, (_, n) => `v${n + 1}`));
  await store.openBoard('b');
  const { folder, files } = await saving;
  assert.deepEqual([folder, files.length, files.slice(0, 8), names(disk).length, most], ['asset-board/png/a', 95, [1, 2, 3, 4, 5, 6, 9, 10].map((n) => `xe-${n}.png`), 95, 3]);
  assert.deepEqual([[...steps].slice(0, 2), [...steps].at(-1), store.get().working], [['Đang lưu ảnh, còn 100', 'Đang lưu ảnh, còn 99'], 'Đang lưu ảnh, còn 1', null]);
  assert.deepEqual(texts(), ['Chưa lưu được xe-7.png và xe-8.png. Không thấy ảnh này nữa. Chưa lưu được xe-50.png, xe-51.png và xe-52.png. Ổ đĩa đã đầy.']);
});

test('two handfuls of files go one after the other, and when nothing could be saved that is all that is said', async () => {
  const disk = board(item('i1', { name: 'Xe', variants: [variant('v1'), variant('v2')] }));
  const { act, store, said } = await deskOn(disk);
  const way = hold(disk, 'savePng');
  const both = [act.savePngs(['v1', 'v2']), act.savePngs(['v2'])];
  await settle();
  assert.equal(way.count(), 2);
  await way.go();
  await way.go();
  assert.equal(way.count(), 1);
  assert.equal(store.get().working, 'Đang lưu ảnh, còn 1');
  await way.go();
  await Promise.all(both);
  assert.deepEqual([said(), store.get().notices.map(({ folder }) => folder)], [['Đã lưu xe-1.png và xe-2.png.', 'Đã lưu xe-2.png.'], ['asset-board/png/a', 'asset-board/png/a']]);
  disk.before = () => { throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await act.savePngs(['v1']);
  assert.deepEqual([said().at(-1), said().length, store.get().working], ['Chưa lưu được xe-1.png. Ổ đĩa đã đầy.', 3, null]);
});
