/** Pictures whose files are gone, cut anew out of what the image tool had drawn: back under their names, and nothing else on the board is another one. */
import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import { pictureId } from '../../../src/core/request.ts';
import type { Id, Missing, Shot, Variant } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { deskOn } from './desk.ts';
import { item, NOW, open, outside, pictures, reader, request, settle, shot, variant, world, type World } from './fake.ts';

afterEach(() => { mock.restoreAll(); });
/** The server answers for a file that is not there. */
const real = globalThis.fetch;
const nobody = () => mock.method(globalThis, 'fetch', async (address: string) => (address.endsWith(':gone') ? new Response(null, { status: 404 }) : real(address)));

const idOf = (file: string, cell = 0): Id => pictureId({ createdAt: NOW }, { file: `${file}.png` }, cell);
/** A picture as the intake makes it. The fake cuts cells of 300, 301… px. */
const drawn = (file: string, cell = 0, patch: Partial<Variant> = {}): Variant => variant(idOf(file, cell), { requestId: file.split('-')[0]!, width: 300 + cell, height: 200, ...patch });
const [A, B, C, OTHER] = [drawn('R001-s01', 0, { state: 'picked', slot: 1 }), drawn('R001-s01', 1), drawn('R001-s01', 2, { state: 'rejected' }), drawn('R001-s02')];
const PART = (from: Variant): Partial<Shot> => ({ from: from.id, wish: 'nơ đỏ', area: 'vung-1.png', state: 'done' });

/** `lost`: the pictures without a file, each with its original in the trash and what is drawn in there. Every other picture holds its own id. */
function board(lost: [Variant, original: string | null, content?: string][]): World {
  const part = drawn('R002-s01', 0, { parent: A.id });
  const items = [item('i1', { name: 'Gấu bông', wanted: 2, variants: [A, OTHER, part] }), item('i2', { name: 'Voi', variants: [C] }), item('i3', { name: 'Xe', variants: [B] })];
  const requests = [request('R001', [shot('R001-s01', ['i1', 'i2', 'i3'], { columns: 3, state: 'done' }), shot('R001-s02', ['i1'], { state: 'done' })]), request('R002', [shot('R002-s01', ['i1'], PART(A))], { format: 2 })];
  const disk = world([{ slug: 'a', items, requests }, { slug: 'b' }]);
  const folder = disk.boards.get('a')!;
  for (const one of items.flatMap(({ variants }) => variants)) if (!lost.some(([{ id }]) => id === one.id)) folder.pictures.set(`images/${one.file}`, new Blob([one.id]));
  folder.pictures.set('images/vung-1-trong.png', new Blob(['nơ']));
  folder.missing = lost.map(([{ file }, original]): Missing => ({ file, hasSmall: true, original }));
  for (const [, original, content = 'xxx'] of lost) if (original) disk.trash.set(original, new Blob([content]));
  return disk;
}
const text = async (disk: World, { file }: Variant, folder = 'images') => disk.boards.get('a')!.pictures.get(`${folder}/${file}`)?.text();
const written = (disk: World) => disk.log.filter((call) => /^(put|save|delete)/.test(call));
const PARTED = drawn('R002-s01');

test('one press brings the whole sheet back, and nothing else on the board is another one: settled, turned down, given to another item', async () => {
  const disk = board([[A, 'sheet'], [B, 'sheet'], [C, 'sheet'], [OTHER, 'single', 'x']]);
  const { store } = await open(disk);
  const before = JSON.stringify([...disk.boards.get('a')!.items]);
  const { items, layout } = store.get().open!;
  assert.equal(await store.restorePictures([A.id]), 3);
  assert.deepEqual(await Promise.all([A, B, C, OTHER].map((one) => text(disk, one))), ['xxx 0', 'xxx 1', 'xxx 2', undefined], 'each its own cell, by its id');
  assert.equal(await text(disk, B, 'thumbs'), 'small xxx 1');
  assert.deepEqual(written(disk).map((call) => call.split(' ')[0]), Array(6).fill('putPicture'), 'no item is written');
  assert.equal(JSON.stringify([...disk.boards.get('a')!.items]), before);
  assert.deepEqual([store.get().open!.items, store.get().open!.layout], [items, layout]);
  assert.deepEqual(store.get().open!.missing.map(({ file }) => file), [OTHER.file]);
  assert.deepEqual([store.get().canUndo, store.get().working], [false, null], 'there is nothing to take back');
});

test('while it goes on the person sees how much is left, and no other board takes the place of this one', async () => {
  const disk = board([[A, 'sheet'], [OTHER, 'single', 'x']]);
  const { store } = await open(disk);
  const seen = new Set<string>();
  store.subscribe(({ working }) => { if (working) seen.add(working); });
  const restoring = store.restorePictures([A.id, OTHER.id]);
  const opening = store.openBoard('b');
  assert.equal(await restoring, 2);
  await opening;
  assert.deepEqual([...seen].slice(0, 2), ['Đang khôi phục ảnh, còn 2', 'Đang khôi phục ảnh, còn 1']);
  assert.deepEqual([store.get().open!.slug, await text(disk, OTHER)], ['b', 'x 0']);
});

test('a picture that is only a new part of another one is put into that again, which comes back first', async () => {
  const disk = board([[PARTED, 'part', 'x'], [A, 'sheet']]);
  const { store } = await open(disk);
  assert.equal(await store.restorePictures([PARTED.id]), 2);
  assert.deepEqual([await text(disk, A), await text(disk, PARTED)], ['xxx 0', 'xxx 0 + x 0 in nơ']);
  const { width } = store.get().open!.items[0]!.variants.find(({ id }) => id === PARTED.id)!;
  assert.equal(width, 'xxx 0'.length);
});

test('without what it was put into, or with a part that does not fit, nothing is written under its name', async () => {
  for (const [lost, content] of [[[[A, null]], 'x'], [[], 'x other']] as [[Variant, null][], string][]) {
    const disk = board([[PARTED, 'part', content], ...lost]);
    const { store } = await open(disk, content === 'x' ? undefined : { work: { takeIn: async (...args) => { const taken = await pictures.takeIn(...args); return { ...taken, cuts: taken.cuts.map((cut) => cut && { ...cut, png: new Blob(['other']) }) }; } } });
    nobody();
    await assert.rejects(store.restorePictures([PARTED.id]), { name: 'ApiError', message: 'Chưa khôi phục được bản 3 của “Gấu bông”. Ảnh này được ghép vào một ảnh khác, mà file của ảnh đó hoặc của vùng đã khoanh không còn.' });
    assert.deepEqual([await text(disk, PARTED), written(disk)], [undefined, []]);
    mock.restoreAll();
  }
});

test('what cannot be cut is named once for each reason, and the rest comes back', async () => {
  const disk = board([[A, 'sheet', 'x.x'], [B, 'sheet', 'x.x'], [C, 'sheet', 'x.x'], [OTHER, 'single', 'x']]);
  disk.trash.delete('single');
  const { store, texts } = await open(disk);
  nobody();
  assert.equal(await store.restorePictures([A.id, OTHER.id]), 2);
  assert.deepEqual(texts(), ['Chưa khôi phục được bản 1 của “Xe”. Cắt lại ảnh AI đã trả về nhưng không thấy món này. Chưa khôi phục được bản 2 của “Gấu bông”. Ảnh AI đã trả về không còn trong thư mục asset-board/trash.']);
  assert.equal(store.get().open!.missing.length, 2, 'the board was read again');
});

test('nothing to restore from is told, and a file that is back meanwhile is no trouble', async () => {
  const disk = board([[A, null]]);
  const { store } = await open(disk);
  await assert.rejects(store.restorePictures([A.id]), { message: 'Máy này không còn gì để khôi phục ảnh đó. Còn file ở chỗ khác thì thả nó vào canvas, không thì nhấn N để vẽ bản khác.' });
  await outside(disk, () => { disk.boards.get('a')!.missing = []; });
  assert.equal(await store.restorePictures([A.id]), 0);
  assert.deepEqual(written(disk), []);
});

test('pressed twice it is done once', async () => {
  const disk = board([[A, 'sheet'], [B, 'sheet']]);
  const { store } = await open(disk);
  assert.deepEqual(await Promise.all([store.restorePictures([A.id]), store.restorePictures([B.id])]), [2, 0]);
  assert.equal(written(disk).length, 4);
});

test('a window that may only look restores nothing', async () => {
  const disk = board([[A, 'sheet']]);
  const { store } = await open(reader(disk));
  await assert.rejects(store.restorePictures([A.id]), /chỉ xem được/);
  assert.deepEqual(written(disk), []);
});

test('restored in one window it is back in the other one', async () => {
  const disk = board([[A, 'sheet']]);
  const [one, two] = [await open(disk), await open(disk)];
  assert.equal(two.store.get().open!.missing.length, 1);
  await one.store.restorePictures([A.id]);
  await outside(disk, () => {});
  assert.deepEqual([one, two].map(({ store }) => store.get().open!.missing), [[], []]);
});

test('a cut that is a little larger today puts its size right, without a step', async () => {
  const disk = board([[A, 'sheet']]);
  const { store, row } = await open(disk, { work: { takeIn: async (...args) => { const taken = await pictures.takeIn(...args); return { ...taken, cuts: taken.cuts.map((cut) => cut && { ...cut, width: 311, height: 207 }) }; } } });
  await store.restorePictures([A.id]);
  const size = ({ width, height, state, slot }: Variant) => [width, height, state, slot];
  assert.deepEqual([size(row('i1')!.variants[0]!), size(disk.boards.get('a')!.items.get('i1')!.variants[0]!)], [[311, 207, 'picked', 1], [311, 207, 'picked', 1]]);
  assert.equal(store.get().canUndo, false);
});

test('a worker that breaks down once does not cost the pictures; a disk that takes nothing says so, and what was there stays', async () => {
  const disk = board([[A, 'sheet']]);
  let calls = 0;
  const { store } = await open(disk, { work: { takeIn: async (...args) => { if (!calls++) throw new Error('Phần xử lý ảnh bị dừng giữa chừng.'); return pictures.takeIn(...args); } } });
  disk.before = (call) => { if (call.startsWith('putPicture')) throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await assert.rejects(store.restorePictures([A.id]), { message: 'Chưa khôi phục được bản 1 của “Gấu bông”. Ổ đĩa đã đầy.' });
  disk.before = () => undefined;
  assert.equal(await store.restorePictures([A.id]), 1);
  assert.equal(calls, 3);
});

test('what the person hears of it: how many are back, how many cannot be, and nothing twice', async () => {
  const { act, said, disk } = await deskOn(board([[A, 'sheet'], [B, 'sheet'], [OTHER, null]]));
  await Promise.all([act.restore([A.id, OTHER.id]), act.restore([A.id, OTHER.id])]);
  assert.deepEqual(said(), ['Đã khôi phục 2 ảnh. 1 ảnh không khôi phục được trên máy này.']);
  await act.restore([A.id]);
  assert.equal(said().at(-1), 'File ảnh đã có lại, không cần khôi phục nữa.');
  await act.restore([OTHER.id]);
  assert.match(said().at(-1)!, /^Máy này không còn gì để khôi phục ảnh đó/);
  await settle();
  assert.equal(written(disk).length, 4);
});
