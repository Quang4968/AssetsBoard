/** Pictures the person brings to an item: what becomes of the files, and taking them back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { item, open, outside, settle, variant, world, type World } from './fake.ts';

const two = () => world([{ slug: 'a', items: [item('i1'), item('i2')] }]);
type Page = Awaited<ReturnType<typeof open>>;
const can = ({ store }: Page) => [store.get().canUndo, store.get().canRedo];
const names = ({ store }: Page) => store.get().open!.items.map(({ name }) => name);
const said = ({ store }: Page) => store.get().notices.map(({ kind, text }) => `${kind}: ${text}`);
const files = (...texts: string[]) => texts.map((text) => new File([text], `${text}.png`));
/** The next picture stays on its way until it is let go. */
function hold(disk: World) {
  const way = { go: () => {} };
  disk.after = (call) => (call.startsWith('putPicture thumbs') ? new Promise<void>((done) => { way.go = done; }) : undefined);
  return way;
}

test('pictures by hand: one variant each at most 2048 px, a file that is no picture is named', async () => {
  const at = await open(two());
  const steps = new Set<string>();
  at.store.subscribe(() => { const { working } = at.store.get(); if (working) steps.add(working); });
  await at.store.dropPictures('i1', [new File(['một'], 'a.png'), new File(['broken'], 'b.pdf'), new File(['hai'], 'c.png')]);
  assert.deepEqual([...steps], ['Đang thêm ảnh, còn 3', 'Đang thêm ảnh, còn 2', 'Đang thêm ảnh, còn 1']);
  assert.deepEqual(at.row('i1')!.variants.map(({ width, requestId, check }) => [width, requestId, check]), [[2048, null, false], [2048, null, false]]);
  assert.deepEqual(said(at), ['error: Chưa thêm được 1 trong 3 ảnh. b.pdf: Đây không phải file ảnh.', 'done: Đã thêm 2 ảnh vào “Món i1”.']);
  assert.equal(at.store.get().working, null);
  const { items, pictures: files } = at.disk.boards.get('a')!;
  const names = items.get('i1')!.variants.map(({ file }) => file);
  assert.deepEqual([names.length, [...files.keys()].sort()], [2, names.flatMap((name) => [`images/${name}`, `thumbs/${name}`]).sort()]);
  assert.deepEqual([await files.get(`images/${names[0]}`)!.text(), await files.get(`thumbs/${names[1]}`)!.text()], ['một 2048', 'small hai']);
  const { length } = at.texts();
  await at.store.dropPictures('i2', [new File(['broken'], 'b.pdf')]);
  assert.deepEqual([at.texts().length, at.texts().at(-1)], [length + 1, 'Chưa thêm được 1 trong 1 ảnh. b.pdf: Đây không phải file ảnh.']);
});

test('a picture without an item makes one that is called like its file', async () => {
  const at = await open(two());
  const names = ['den-ban_cu.png', 'Rô-bốt_2.png', 'Gấu bông.PNG', '__.png'];
  await at.store.dropPictures(null, names.map((name) => new File([name], name)));
  assert.deepEqual(at.store.get().open!.items.slice(2).map(({ name }) => name), ['den ban cu', 'Rô-bốt 2', 'Gấu bông', 'Ảnh']);
});

test('a picture brought to an item that is settled does not take the place of the settled one, and that is said', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1', { state: 'picked', slot: 1 })] })] }]));
  await at.store.dropPictures('i1', files('sửa ở ngoài'));
  assert.deepEqual(at.row('i1')!.variants.map(({ state }) => state), ['picked', 'new']);
  assert.deepEqual(at.texts(), ['Đã thêm 1 ảnh vào “Món i1”. Ảnh đang chốt vẫn như cũ.']);
});

test('pictures the person brings are one step: undo takes all of them off the board, redo brings them back', async () => {
  const at = await open(two());
  const { disk, store, row, texts } = at;
  const { items, pictures } = disk.boards.get('a')!;
  const saved = async () => { await store.flush(); return items.get('i1')!.variants.map(({ state }) => state); };
  store.editItem('i2', { name: 'Xe' });
  await store.dropPictures('i1', files('một', 'hai'));
  const own = row('i1')!.variants;
  assert.deepEqual([own.length, texts(), await saved()], [2, ['Đã thêm 2 ảnh vào “Món i1”.'], ['new', 'new']]);
  store.togglePick([own[1]!.id]);
  store.undo();
  store.undo();
  // The step before it stays, and so do the files.
  assert.deepEqual([names(at), await saved(), pictures.size, can(at)], [['Món i1', 'Xe'], [], 4, [true, true]]);
  store.redo();
  assert.deepEqual([row('i1')!.variants, await saved()], [own, ['new', 'new']]);
  store.redo();
  assert.deepEqual(await saved(), ['new', 'picked']);
  // Another handful is another step.
  store.editItem('i1', { name: '' });
  await store.dropPictures('i1', files('ba'));
  assert.deepEqual([row('i1')!.variants.length, texts().at(-1)], [3, 'Đã thêm 1 ảnh vào món thứ 1. Ảnh đang chốt vẫn như cũ.']);
  store.undo();
  assert.deepEqual([row('i1')!.name, await saved()], ['', ['new', 'picked']]);
});

test('an undo while pictures are being added is meant for them, unless something was done since', async () => {
  const at = await open(two());
  const { store, row, texts } = at;
  const way = hold(at.disk);
  const notes = () => ['i1', 'i2'].map((id) => row(id)!.note);
  const count = () => row('i1')!.variants.length;
  store.editItem('i1', { note: 'gỗ' });
  let adding = store.dropPictures('i1', files('một'));
  await settle();
  store.undo();
  assert.deepEqual([notes(), count()], [['gỗ', ''], 0]);
  way.go();
  await adding;
  assert.deepEqual([notes(), count(), can(at)], [['gỗ', ''], 0, [true, true]]);
  store.redo();
  assert.equal(count(), 1);
  // Something else was done while they were on their way: that goes first, and at once.
  adding = store.dropPictures('i1', files('hai'));
  await settle();
  store.editItem('i2', { note: 'sắt' });
  store.undo();
  assert.deepEqual(notes(), ['gỗ', '']);
  store.undo();
  way.go();
  await adding;
  assert.deepEqual([notes(), count()], [['gỗ', ''], 1]);
  // Nothing came of it, so there is nothing to take back.
  adding = store.dropPictures('i1', files('broken'));
  store.undo();
  await adding;
  assert.deepEqual([notes(), count(), texts().at(-1)], [['gỗ', ''], 1, 'Chưa thêm được 1 trong 1 ảnh. broken.png: Đây không phải file ảnh.']);
  store.undo();
  assert.equal(count(), 0);
});

test('a row that the person removes while its pictures are being added comes back with them', async () => {
  const at = await open(two());
  const way = hold(at.disk);
  const adding = at.store.dropPictures('i1', files('gau'), [900, 900]);
  await settle();
  at.store.removeItems(['i1']);
  way.go();
  await adding;
  assert.deepEqual([names(at), at.texts()], [['Món i2'], []]);
  at.store.undo();
  assert.deepEqual([at.row('i1')!.variants.length, can(at)], [1, [false, true]]);
  assert.deepEqual(at.store.get().open!.layout.places[at.row('i1')!.variants[0]!.id], [900, 900], 'where they were put down');
});

test('pictures brought for a row that is gone by now are named, and not lost without a word', async () => {
  const at = await open(two());
  const way = hold(at.disk);
  const adding = at.store.dropPictures('i1', files('gau'));
  await settle();
  await outside(at.disk, () => { at.disk.boards.get('a')!.items.delete('i1'); });
  way.go();
  await adding;
  assert.deepEqual(names(at), ['Món i2']);
  assert.match(at.texts().join(), /^Chưa thêm được gau\.png: món đó không còn trên board/);
  assert.deepEqual(can(at), [false, false]);
});
