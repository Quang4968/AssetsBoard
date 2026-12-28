/** What a person begins with a picture whose file is not there: they hear of it at once, and nothing is made that comes to nothing. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { Ask, Item, Missing, Shot } from '../../../src/shared/types.ts';
import { remember } from '../../../src/web/app/prefs.ts';
import { deskOn, picked } from './desk.ts';
import { item, open, outside, painter, reader, request, settle, shot, variant, world, type World } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });

const real = globalThis.fetch;
/** The server answers for a file that is not there. */
const nobody = () => mock.method(globalThis, 'fetch', async (address: string) => (address.endsWith(':gone') ? new Response(null, { status: 404 }) : real(address)));
const gone = (id: string, original: string | null = 'x'): Missing => ({ file: `${id}.png`, hasSmall: true, original });
const bears = (): Item[] => [item('i1', { name: 'Gấu bông', wanted: 3, variants: [variant('v1'), variant('v2'), variant('v3')] })];
/** Every picture that is not `lost` holds its own id. */
function board(lost: Missing[], items = bears(), shots: Shot[] = []): World {
  const disk = world([{ slug: 'a', items, requests: shots.length ? [request('R001', shots)] : [], board: { variants: 1 } }]);
  const folder = disk.boards.get('a')!;
  for (const { id, file } of items.flatMap(({ variants }) => variants)) if (!lost.some((one) => one.file === file)) folder.pictures.set(`images/${file}`, new Blob([id]));
  folder.missing = lost;
  return disk;
}
const LACKS = (n: number, doing: string) => `Bản ${n} của “Gấu bông” thiếu file ảnh nên chưa ${doing} được. Bấm Khôi phục ảnh trên ảnh đó rồi làm lại.`;
const restores = ({ store }: Awaited<ReturnType<typeof open>>) => store.get().notices.map(({ restores: ids }) => ids);

test('saved as PNG are those that are there, and the others are named with a way to have them back', async () => {
  const at = await deskOn(board([gone('v2')]));
  await at.act.savePngs(['v1', 'v2', 'v3']);
  assert.deepEqual([...at.disk.singles.keys()].map((path) => path.split('/').at(-1)), ['gau-bong-1.png', 'gau-bong-3.png']);
  assert.deepEqual(at.said(), [LACKS(2, 'lưu PNG'), 'Đã lưu gau-bong-1.png và gau-bong-3.png.']);
  assert.deepEqual(restores(at), [['v2'], undefined]);
  at.disk.log.length = 0;
  await at.act.savePngs(['v2']);
  assert.deepEqual([at.said().at(-1), restores(at).at(-1), at.disk.log], [LACKS(2, 'lưu PNG'), ['v2'], []], 'with none of them there nobody is asked for anything');
  await assert.rejects(at.store.savePngs(['v2']), { name: 'ApiError', message: LACKS(2, 'lưu PNG') });
});

test('a file that went away without a word: the board is read again, and then it says which one it is', async () => {
  const disk = board([]);
  const at = await open(disk);
  nobody();
  disk.boards.get('a')!.pictures.delete('images/v2.png');
  await assert.rejects(at.store.openPicture('v2'), { status: 404 }, 'the server says nothing else of it: it stays as it was');
  disk.boards.get('a')!.missing = [gone('v2')];
  await assert.rejects(at.store.openPicture('v2'), { status: 410, message: LACKS(2, 'mở') });
  assert.deepEqual(at.store.get().open!.missing, [gone('v2')]);
  disk.log.length = 0;
  await assert.rejects(at.store.cropPicture('v2', { left: 0, top: 0, right: 9, bottom: 9 }), { status: 410, message: LACKS(2, 'cắt') });
  assert.deepEqual(disk.log, [], 'known by now, so nobody is asked');
});

test('an export that lacks a picture writes nothing at all; one that goes away in the middle is named', async () => {
  const items = [item('60', { name: 'Gấu bông', wanted: 2, variants: [picked('v1'), variant('v2', { state: 'picked', slot: 2 })] })];
  const at = await open(board([gone('v2')], items));
  assert.deepEqual(at.store.planExport().problems, [{ text: 'Bản 2 của “Gấu bông” thiếu file ảnh. Khôi phục ảnh, hoặc chốt bản khác.', itemId: '60', pictureId: 'v2' }]);
  await assert.rejects(at.store.runExport(() => {}), /^ApiError: Bản 2 của “Gấu bông” thiếu file ảnh/);
  assert.deepEqual([...at.disk.exports], []);
  await outside(at.disk, () => { at.disk.boards.get('a')!.missing = []; });
  nobody();
  at.disk.before = (call) => { if (call.startsWith('loadBoard')) at.disk.boards.get('a')!.missing = [gone('v2')]; };
  await assert.rejects(at.store.runExport(() => {}), { message: `Chưa xuất xong, dừng ở 60-2.png (Gấu bông (2)). ${LACKS(2, 'xuất')}` });
});

test('settled is settled: a colleague without the whole files may decide by the small ones, and hears what the export will want', async () => {
  const at = await deskOn(board([gone('v2'), gone('v3', null)]));
  at.act.settle(['v1']);
  assert.deepEqual(at.said(), []);
  at.act.settle(['v2']);
  assert.deepEqual([at.states(), at.said(), restores(at)], ['v1 picked, v2 picked, v3 new', ['Đã chốt, nhưng bản 2 của “Gấu bông” thiếu file ảnh nên chưa xuất được. Bấm Khôi phục ảnh trên ảnh đó.'], [['v2']]]);
  at.act.settle(['v2']);
  assert.equal(at.said().length, 1, 'to free one needs no file');
  at.act.settle(['v3']);
  assert.equal(at.said().at(-1), 'Đã chốt, nhưng bản 3 của “Gấu bông” thiếu file ảnh nên chưa xuất được. Nhấn N trên ảnh đó để vẽ bản khác.');
  assert.equal(at.store.get().notices.at(-1)!.kind, 'info');
});

test('a notice about missing files goes when they are there, and stays as long as one is not', async () => {
  const at = await deskOn(board([gone('v1'), gone('v2')]));
  await at.act.savePngs(['v1', 'v2']);
  const lack = (missing: Missing[]) => outside(at.disk, () => { at.disk.boards.get('a')!.missing = missing; });
  await lack([gone('v2')]);
  assert.equal(at.said().length, 1);
  await lack([]);
  assert.deepEqual(at.said(), []);
});

test('no window opens for a picture that lacks its file, and no frame', async () => {
  const at = await deskOn(board([gone('v2')]));
  at.act.edit('v2');
  assert.equal(at.said().at(-1), LACKS(2, 'sửa'));
  at.act.crop('v2');
  assert.equal(at.said().at(-1), LACKS(2, 'cắt'));
  assert.deepEqual(at.store.get().view.chosen, []);
});

test('no request is made that starts from it or names it', async () => {
  const at = await deskOn(board([gone('v2')]));
  const asks: Ask[] = [{ kind: 'again', pictures: ['v2'], wish: 'nơ đỏ', together: false }, { kind: 'again', pictures: ['v1'], wish: 'như @[v2]', together: false }, { kind: 'new', text: 'gấu trúc', like: ['v2'] }];
  for (const ask of asks) {
    assert.equal(await at.act.ask(ask), false);
    assert.equal(at.said().at(-1), LACKS(2, 'vẽ từ ảnh đó'));
  }
  assert.deepEqual([at.store.get().open!.requests, at.store.get().open!.items.length, at.disk.log, at.lines()], [[], 1, [], []]);
});

const failed = (n: number, more: Partial<Shot>) => shot(`R001-s0${n}`, ['i1'], { state: 'failed', reason: 'Hết lượt', wish: 'nơ đỏ', ...more });
const WHY = 'Thiếu file ảnh gửi kèm: bản 2 của “Gấu bông”. Có lại file đó thì thử lại được.';

test('asked again without what it is drawn from: the reason at once, no window about an account, no request is written', async () => {
  const at = await deskOn(board([gone('v2')], bears(), [failed(1, { from: 'v2' }), failed(2, { from: 'v2' })]));
  at.disk.painter = painter();
  at.disk.emit({ type: 'painter', painter: at.disk.painter });
  await settle();
  await at.act.askAgain(['R001']);
  assert.deepEqual([at.said(), restores(at), at.disk.log, at.lines(), at.words()], [[WHY], [['v2']], [], [], []]);
  // The store says the same to whoever asks it alone, and keeps the reason with the picture.
  await assert.rejects(at.store.resumeRequests(['R001']), { name: 'ApiError', message: WHY });
  assert.deepEqual(at.shots(), [`failed: ${WHY}`, `failed: ${WHY}`]);
  await assert.rejects(at.store.resumeRequests(['R001']), { message: WHY }, 'also when nothing about it is new');
  // The file is there again, and the person has agreed to that account before.
  await outside(at.disk, () => { at.disk.boards.get('a')!.missing = []; });
  remember('agreed', `${at.disk.painter.pays} ${at.disk.painter.who}`);
  await at.act.askAgain(['R001']);
  assert.deepEqual([at.shots(), at.disk.log.filter((call) => call.startsWith('draw')).length], [['waiting', 'waiting'], 1]);
});

test('of several shots those go on that can, and the others say why not', async () => {
  const at = await deskOn(board([gone('v2')], bears(), [failed(1, { from: 'v2' }), failed(2, { from: 'v1' })]));
  await at.act.askAgain(['R001']);
  assert.deepEqual([at.shots(), at.lines().length], [[`failed: ${WHY}`, 'waiting'], 1]);
  const { request: saved, text } = at.disk.boards.get('a')!.requests.get('R001')!;
  assert.deepEqual([saved.shots.map(({ tries }) => tries), /s01\.png/.test(text), /s02\.png/.test(text)], [[undefined, 1], false, true]);
});

test('an outlined part that is gone has no picture to bring back, and its notice stays', async () => {
  const at = await deskOn(board([{ file: 'vung-1.png', hasSmall: false, original: null }], bears(), [failed(1, { from: 'v1', area: 'vung-1.png' })]));
  await at.act.askAgain(['R001']);
  assert.deepEqual([at.said(), restores(at)], [['Không còn file của vùng đã khoanh. Mở Sửa ảnh, khoanh lại vùng đó rồi nhờ vẽ lại.'], [undefined]]);
});

test('a window that may only look says that, and nothing of files', async () => {
  const at = await deskOn(reader(board([gone('v2')], bears(), [failed(1, { from: 'v2' })])));
  await at.act.askAgain(['R001']);
  assert.match(at.said().join(), /^Asset Board khác đang mở project này/);
  at.act.settle(['v2']);
  assert.doesNotMatch(at.said().join(), /thiếu file/);
});
