import assert from 'node:assert/strict';
import { test } from 'node:test';
import { originOf } from '../../../src/core/export.ts';
import type { ExportPreset, Item, Pictures } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { item, open, pictures, settle, style, variant, world } from './fake.ts';

const FOLDER = 'asset-board/exports/do-choi';
const locked = (id: string, slot = 1) => variant(id, { state: 'picked', slot });
async function board(items: Item[], preset: Partial<ExportPreset> = {}, work: Partial<Pictures> = {}) {
  const plain: ExportPreset = { pattern: '{ma}-{so}', useSize: false, square: false, margin: 4, overview: false };
  const disk = world([{ slug: 'do-choi', name: 'Đồ chơi', items, board: { export: { ...plain, ...preset } } }]);
  for (const { variants } of items) for (const { file } of variants) disk.boards.get('do-choi')!.pictures.set(`images/${file}`, new Blob([file]));
  return open(disk, { work });
}

test('nothing is written while the plan has problems; the first one is the sentence', async () => {
  const { disk, store } = await board([item('60', { variants: [locked('v1')] }), item('x', { code: '', name: 'Gấu', variants: [locked('v2')] })]);
  const { problems } = store.planExport();
  assert.equal(problems.length, 1);
  await assert.rejects(store.runExport(() => {}), (error: Error) => error instanceof ApiError && error.message === problems[0]!.text);
  assert.deepEqual(disk.log, []);
  const empty = await board([item('60')]);
  await assert.rejects(empty.store.runExport(() => {}), { name: 'ApiError', message: /Chưa chốt ảnh nào/ });
});

test('every settled picture under its name, three at a time, with a step after each', async () => {
  let now = 0; let most = 0;
  const slow: Partial<Pictures> = { async exportPicture(...args) {
    most = Math.max(most, ++now);
    await settle(2);
    now--;
    return pictures.exportPicture(...args);
  } };
  const items = ['1', '2', '3', '4', '5', '6', '7'].map((id) => item(id, { size: 100, variants: [locked(`v${id}`), variant(`w${id}`)] }));
  const { disk, store } = await board(items, { useSize: true, square: true }, slow);
  const steps: [number, number][] = [];
  assert.deepEqual(await store.runExport((done, all) => steps.push([done, all])), { written: 7, same: 0, folder: FOLDER, kept: [], moved: [], old: [] });
  assert.equal(most, 3);
  assert.deepEqual(steps, [1, 2, 3, 4, 5, 6, 7].map((n) => [n, 7]));
  assert.deepEqual([...disk.exports.keys()].sort(), items.map(({ id }) => `${FOLDER}/${id}-1.png`));
  assert.equal(disk.exports.get(`${FOLDER}/3-1.png`), 'v3.png 100 true 4');
  disk.boards.get('do-choi')!.pictures.set('images/v3.png', new Blob(['khác']));
  assert.deepEqual(await store.runExport(() => {}), { written: 1, same: 6, folder: FOLDER, kept: [], moved: [], old: [] });
});

test('the overview shows every picture as large as it is in its file, and does not count as an exported one', async () => {
  const own = [locked('v2', 2), locked('v1', 1)];
  // The second item asks for more than there is: its picture stays as small as it was drawn.
  const items = [
    item('60', { name: 'Gấu', size: 100, wanted: 2, variants: own }),
    item('61', { name: 'Xe', size: 800, variants: [locked('v3')] }), item('62', { name: 'Vịt', variants: [locked('v4')] }),
  ];
  const { disk, store } = await board(items, { useSize: true, overview: true });
  const steps: number[] = [];
  assert.deepEqual(await store.runExport((done) => steps.push(done)), { written: 4, same: 0, folder: FOLDER, kept: [], moved: [], old: [] });
  assert.deepEqual(steps, [1, 2, 3, 4]);
  const overview = () => disk.exports.get(`${FOLDER}/tong-quan-do-choi.png`);
  assert.equal(overview(), 'Đồ chơi\nGấu (1) 100x50\nGấu (2) 100x50\nXe 400x200\nVịt 400x200');
  store.setBoard({ export: { square: true, margin: 10 } });
  await store.runExport(() => {});
  assert.equal(overview(), 'Đồ chơi\nGấu (1) 80x40\nGấu (2) 80x40\nXe 400x200\nVịt 400x200', 'without the border of the square');
});

test('pictures of earlier exports that do not belong to this one are named, and go when the person says so', async () => {
  const { disk, store } = await board([item('60', { variants: [locked('v1')] }), item('Gau', { variants: [locked('v2')] })], { overview: true });
  disk.boards.set('khac', { ...disk.boards.get('do-choi')!, board: { ...disk.boards.get('do-choi')!.board, id: 'khac' } });
  await store.runExport(() => {});
  store.toggleReject(['v1']);
  // On most disks it is the same file, and throwing it away would take the new picture along.
  store.editItem('Gau', { code: 'gau' });
  disk.exports.delete(`${FOLDER}/Gau-1.png`);
  disk.exports.set(`${FOLDER}/GAU-1.png`, 'cũ');
  store.setBoard({ export: { overview: false } });
  const { old } = await store.runExport(() => {});
  assert.deepEqual(old, ['60-1.png', 'tong-quan-do-choi.png']);
  disk.exports.set('asset-board/exports/khac/60-1.png', 'của board khác');
  await store.openBoard('khac');
  await store.dropOldExports(old);
  assert.deepEqual([...disk.exports.keys()].filter((path) => path.includes('60-1') || path.includes('tong-quan')), ['asset-board/exports/khac/60-1.png']);
});

test('what a person painted over in the folder stays and is named, until the picture under this name is another one, or the person lets it go', async () => {
  const items = [
    item('60', { wanted: 2, variants: [locked('v1'), variant('v2')] }), item('61', { variants: [locked('v3')] }), item('62', { variants: [locked('v4')] }),
  ];
  const { disk, store } = await board(items, { overview: true });
  const file = (name: string) => disk.exports.get(`${FOLDER}/${name}.png`);
  const paint = (...names: string[]) => { for (const name of names) disk.exports.set(`${FOLDER}/${name}.png`, 'vẽ tay'); };
  const run = async () => { const { written, same, kept, old } = await store.runExport(() => {}); return [written, same, kept, old]; };
  assert.deepEqual(await run(), [3, 0, [], []]);
  const { lines } = store.planExport();
  assert.deepEqual(lines.map(({ file: name }) => disk.origins.get(`${FOLDER}/${name}`)!.from), lines.map((line) => originOf(line, store.get().open!.board.export)));
  paint('62-1', '60-1', 'tong-quan-do-choi');
  assert.deepEqual(await run(), [0, 1, ['60-1.png', '62-1.png'], []]);
  // The overview is always written.
  assert.deepEqual(['60-1', '62-1', 'tong-quan-do-choi'].map(file), ['vẽ tay', 'vẽ tay', 'Đồ chơi\nMón 60 400x200\nMón 61 400x200\nMón 62 400x200']);
  store.togglePick(['v1']);
  store.togglePick(['v2']);
  assert.deepEqual([await run(), file('60-1')], [[1, 1, ['62-1.png'], []], 'v2.png null false 4']);
  await store.dropOldExports(['62-1.png']);
  assert.deepEqual([await run(), file('62-1')], [[1, 2, [], []], 'v4.png null false 4']);
  paint('62-1');
  store.setBoard({ export: { square: true, margin: 10 } });
  const { written, moved } = await store.runExport(() => {});
  assert.deepEqual([written, moved, file('62-1')], [3, ['62-1.png'], 'v4.png null true 10'], 'the picture somebody painted is said to be in the trash');
  assert.deepEqual((await store.runExport(() => {})).moved, []);
});

test('a picture that cannot be exported stops the rest and is named', async () => {
  const items = Array.from({ length: 12 }, (_, n) => item(`${n + 1}`, { name: `Món ${n + 1}`, variants: [locked(`v${n + 1}`)] }));
  const { disk, store } = await board(items, { overview: true });
  disk.before = (call) => { if (call === 'putExport 2-1.png') throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await assert.rejects(store.runExport(() => {}), { name: 'ApiError', message: 'Chưa xuất xong, dừng ở 2-1.png (Món 2). Ổ đĩa đã đầy.' });
  await settle();
  assert.ok(disk.log.length <= 5, disk.log.join());
  assert.equal(disk.log.some((call) => call.includes('tong-quan')), false);
});

test('an export that broke off says nothing more of how far it is, whatever is still being written', async () => {
  const { disk, store } = await board(['1', '2', '3'].map((id) => item(id, { variants: [locked(`v${id}`)] })));
  let letGo = () => {};
  const slow = new Promise<void>((done) => { letGo = done; });
  disk.before = (call) => { if (call === 'putExport 3-1.png') throw new ApiError(500, 'Ổ đĩa đã đầy.'); return call.startsWith('putExport') ? slow : undefined; };
  const steps: number[] = [];
  await assert.rejects(store.runExport((done) => steps.push(done)), { message: /dừng ở 3-1\.png/ });
  letGo();
  await settle();
  assert.deepEqual([steps, disk.exports.size], [[], 2], 'the card would say for ever that it is at work');
});

test('what went to the trash is told by the next export when this one broke off, and so is an overview that somebody drew on', async () => {
  const items = ['1', '2', '3', '4', '5', '6'].map((code) => item(code, { variants: [locked(`v${code}`), ...(code === '1' ? [variant('w1')] : [])] }));
  const { disk, store } = await board(items, { overview: true });
  await store.runExport(() => {});
  disk.exports.set(`${FOLDER}/1-1.png`, 'vẽ tay');
  store.togglePick(['w1']);
  disk.before = (call) => { if (call === 'putExport 6-1.png') throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await assert.rejects(store.runExport(() => {}));
  await settle();
  disk.before = () => undefined;
  disk.exports.set(`${FOLDER}/tong-quan-do-choi.png`, 'ghi chú');
  assert.deepEqual((await store.runExport(() => {})).moved, ['1-1.png', 'tong-quan-do-choi.png']);
  assert.deepEqual((await store.runExport(() => {})).moved, [], 'once');
});

test('references: at most three, 1024 px, the picture before the style names it, and it stays when the style lets go of it', async () => {
  const { disk, store, texts } = await open(world([{ slug: 'a' }], [style('mem', { refs: ['cu.png'] }), style('moi')]));
  const refs = () => store.get().project!.styles[0]!.refs;
  const files = (...names: string[]) => names.map((text) => new File([text], `${text}.png`));
  store.editStyle('mem', { rules: 'warm' });
  await store.addRefs('mem', files('1', 'broken', '3'));
  assert.equal(refs().length, 2);
  // What is unsaved of the style goes first: a folder with pictures alone is no style.
  assert.deepEqual(disk.log, ['saveStyle mem', 'putRef mem', 'saveStyle mem']);
  assert.equal(await disk.refs.get(`mem/${refs()[1]}`)!.text(), '1 1024');
  assert.deepEqual(texts(), [
    'Ảnh mẫu đã đủ 3 nên 1 ảnh còn lại vào kho ảnh mẫu.',
    'Chưa thêm được 1 trong 2 ảnh. broken.png: Đây không phải file ảnh.',
    'Chưa thêm ảnh nào. Bỏ qua 1 ảnh quá nhỏ.',
  ]);
  // Exactly as many as fit: nothing is left out, so nothing is said.
  await store.addRefs('moi', files('1', '2', '3'));
  assert.deepEqual([store.get().project!.styles[1]!.refs.length, texts().length], [3, 3]);
  // Two handfuls in a row: the second one finds out what the first one left free.
  await Promise.all([store.addRefs('mem', files('bốn')), store.addRefs('mem', files('năm'))]);
  assert.equal(refs().length, 3);
  assert.deepEqual(texts().slice(-2), ['Ảnh mẫu đã đủ 3 nên ảnh này vào kho ảnh mẫu.', 'Đã thêm 1 ảnh vào kho ảnh mẫu, chưa tới 1 MB.']);
  assert.deepEqual(disk.libraries.get('mem')!.pictures.map(({ name }) => name), ['năm']);
  disk.log.length = 0;
  const [, gone] = refs();
  await store.removeRef('mem', gone!);
  await store.removeRef('mem', gone!);
  // An agent that is still drawing reads the picture by its path.
  assert.deepEqual([disk.log, disk.refs.has(`mem/${gone}`)], [['saveStyle mem'], true]);
  assert.equal(refs().includes(gone!), false);
  assert.deepEqual(disk.styles.get('mem')!.refs, refs());
});
