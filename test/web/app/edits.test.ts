import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import type { TableRow } from '../../../src/shared/types.ts';
import { bring, item, open, outside, request, settle, shot, style, variant, world } from './fake.ts';

afterEach(() => { mock.restoreAll(); });

const two = () => world([{ slug: 'a', items: [item('i1'), item('i2')] }]);
const line = (name: string): TableRow => ({ code: '', name, note: '', wanted: 1, size: null, start: 1 });
type Page = Awaited<ReturnType<typeof open>>;
const can = ({ store }: Page) => [store.get().canUndo, store.get().canRedo];
const names = ({ store }: Page) => store.get().open!.items.map(({ name }) => name);

test('typing in one field of one item is one step, another field or item is the next', async () => {
  const at = await open(two());
  const { store, row } = at;
  for (const text of ['G', 'Gấ', 'Gấu']) store.editItem('i1', { name: text });
  for (const text of ['n', 'nâu']) store.editItem('i1', { note: text });
  store.editItem('i2', { name: 'Xe' });
  store.undo();
  assert.deepEqual(names(at), ['Gấu', 'Món i2']);
  store.undo();
  assert.deepEqual([row('i1')!.name, row('i1')!.note], ['Gấu', '']);
  store.undo();
  assert.deepEqual([names(at), can(at)], [['Món i1', 'Món i2'], [false, true]]);
  store.redo(); store.redo(); store.redo();
  assert.deepEqual([names(at), row('i1')!.note, can(at)], [['Gấu', 'Xe'], 'nâu', [true, false]]);
  // Two fields at once, as from a form, are a step of their own.
  store.editItem('i2', { name: 'Tàu', note: 'dài' });
  store.editItem('i2', { name: 'Tàu hoả' });
  store.undo();
  assert.deepEqual([row('i2')!.name, row('i2')!.note], ['Tàu', 'dài']);
});

test('typed back to what it was leaves no step, and a letter after an undo starts a new one', async () => {
  const at = await open(two());
  at.store.editItem('i1', { name: 'Món i' });
  at.store.editItem('i1', { name: 'Món i1' });
  assert.deepEqual(can(at), [false, false]);
  at.store.editItem('i1', { name: 'A' });
  at.store.undo();
  at.store.editItem('i1', { name: 'B' });
  at.store.editItem('i1', { name: 'BC' });
  assert.deepEqual(can(at), [true, false]);
  at.store.undo();
  assert.equal(names(at)[0], 'Món i1');
  // Also when the step before it is about another field of the item.
  at.store.editItem('i2', { note: 'đỏ' });
  at.store.editItem('i2', { name: 'X' });
  at.store.undo();
  at.store.editItem('i2', { name: 'Xe' });
  at.store.undo();
  assert.deepEqual([at.row('i2')!.name, at.row('i2')!.note], ['Món i2', 'đỏ']);
});

test('the same field changed again after a while is a step of its own', async () => {
  let clock = 1000;
  mock.method(performance, 'now', () => clock);
  const at = await open(two());
  at.store.editItem('i1', { name: 'Gấu' });
  clock += 2900;
  at.store.editItem('i1', { name: 'Gấu bông' });
  clock += 3100;
  at.store.editItem('i1', { name: 'Gấu bông nâu' });
  at.store.undo();
  assert.equal(names(at)[0], 'Gấu bông');
  at.store.undo();
  assert.equal(names(at)[0], 'Món i1');
});

test('a hundred steps are kept for each board', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1'), item('i2')] }, { slug: 'b', items: [item('i1')] }]));
  for (let n = 1; n <= 130; n++) at.store.editItem(n % 2 ? 'i1' : 'i2', { name: `${n}` });
  await at.store.openBoard('b');
  assert.deepEqual(can(at), [false, false]);
  at.store.editItem('i1', { name: 'Khác' });
  await at.store.openBoard('a');
  let steps = 0;
  for (; at.store.get().canUndo; steps++) at.store.undo();
  assert.equal(steps, 100);
  assert.deepEqual(names(at), ['29', '30']);
  await at.store.openBoard('b');
  at.store.undo();
  assert.deepEqual(names(at), ['Món i1']);
});

test('undo never takes pictures away that arrived in between', async () => {
  const items = [item('i1', { variants: [variant('v1')] }), item('i2')];
  const at = await open(world([{ slug: 'a', items, requests: [request('R001', [shot('R001-s01', ['i1'])])] }]));
  at.store.editItem('i1', { name: 'Gấu' });
  at.store.togglePick(['v1']);
  await bring(at.disk, 'R001-s01.png', 'x');
  assert.equal(at.row('i1')!.variants.length, 2);
  at.store.undo(); at.store.undo();
  assert.equal(at.row('i1')!.name, 'Món i1');
  assert.deepEqual(at.row('i1')!.variants.map(({ state }) => state), ['new', 'new']);
  assert.equal(at.store.get().canUndo, false);
  await at.store.flush();
  assert.equal(at.disk.boards.get('a')!.items.get('i1')!.variants.length, 2);
});

test('taking back "add" keeps the rows that have pictures by now, and says so', async () => {
  const at = await open(two());
  const draw = async (id: string) => {
    await at.store.makeRequest({ kind: 'items', items: [id] });
    await bring(at.disk, at.store.get().open!.requests.at(-1)!.shots[0]!.file, 'x');
  };
  at.store.addItems([line('Gấu'), line('Xe')]);
  const [, , bear, car] = at.store.get().open!.items;
  await draw(bear!.id);
  at.store.undo();
  assert.match(at.texts().at(-1)!, /^Đã bỏ chờ các ảnh vừa yêu cầu\./, 'the request was the last thing');
  at.store.undo();
  assert.deepEqual(names(at), ['Món i1', 'Món i2', 'Gấu']);
  assert.match(at.texts().at(-1)!, /Giữ lại 1 món vì đã có ảnh/);
  at.store.redo();
  assert.deepEqual(names(at), ['Món i1', 'Món i2', 'Gấu', 'Xe']);
  assert.equal(at.row(bear!.id)!.variants.length, 1);
  assert.deepEqual(at.shots(), ['done', 'cancelled', 'cancelled']);
  at.store.redo();
  assert.deepEqual(at.shots(), ['done', 'waiting', 'waiting'], 'waited for again');

  await draw(car!.id);
  for (let n = 0; n < 3; n++) at.store.undo();
  assert.equal(names(at).length, 4);
  assert.deepEqual(can(at), [false, true], 'the two requests can be waited for again');
});

test('a picture of an item that was just removed comes back with the item', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1'), item('i2')], requests: [request('R001', [shot('R001-s01', ['i1', 'i2'])])] }]));
  at.store.removeItems(['i1']);
  await bring(at.disk, 'R001-s01.png', 'xx');
  assert.equal(at.row('i1'), undefined);
  assert.equal(at.row('i2')!.variants.length, 1);
  at.store.undo();
  const [picture] = at.row('i1')!.variants;
  assert.ok(at.disk.boards.get('a')!.pictures.has(`images/${picture!.file}`));
  at.store.redo();
  assert.equal(at.row('i1'), undefined);
  at.store.undo();
  assert.equal(at.row('i1')!.variants.length, 1);
});

test('a settled picture takes the lowest free number, undo and turning down work on the picture alone', async () => {
  const { store, row } = await open(world([{ slug: 'a', items: [item('i1', { wanted: 2, variants: [variant('v1'), variant('v2')] })] }]));
  const marks = () => row('i1')!.variants.map(({ state, slot }) => [state, slot]);
  store.togglePick(['v2']);
  store.togglePick(['v1']);
  assert.deepEqual(marks(), [['picked', 2], ['picked', 1]]);
  store.undo();
  assert.deepEqual(marks(), [['new', null], ['picked', 1]]);
  store.toggleReject(['v2']);
  store.togglePick(['v1']);
  assert.deepEqual(marks(), [['picked', 1], ['rejected', null]]);
});

test('several pictures at once, of one item or of many, are one step', async () => {
  const items = [
    item('i1', { variants: [variant('v1', { state: 'picked', slot: 1 }), variant('v2'), variant('v3')] }),
    item('i2', { wanted: 2, variants: [variant('v4'), variant('v5')] }), item('i3'),
  ];
  const at = await open(world([{ slug: 'a', items }]));
  const { store } = at;
  const marks = () => store.get().open!.items.map(({ variants }) => variants.map(({ id, state, slot }) => id + { new: '', picked: `=${slot}`, rejected: '-' }[state]).join(' '));
  const start = ['v1=1 v2 v3', 'v4 v5', ''];
  store.togglePick(['v2', 'v5', 'v4']);
  assert.deepEqual(marks(), ['v1 v2=1 v3', 'v4=2 v5=1', ''], 'an item that needs one lets go of the one it had');
  // They all are settled, so they are freed.
  store.togglePick(['v2', 'v4']);
  assert.deepEqual(marks(), ['v1 v2 v3', 'v4 v5=1', '']);
  store.toggleReject(['v1', 'v2', 'v5']);
  assert.deepEqual(marks(), ['v1- v2- v3', 'v4 v5-', '']);
  store.toggleReject(['v1', 'v3']);
  assert.deepEqual(marks(), ['v1- v2- v3-', 'v4 v5-', ''], 'not all of them were turned down');
  store.toggleReject(['v1', 'v3', 'v5']);
  assert.deepEqual(marks(), ['v1 v2- v3', 'v4 v5', '']);
  store.movePictures(['v1', 'v4', 'gone'], 'i3');
  assert.deepEqual(marks(), ['v2- v3', 'v5', 'v1 v4']);
  const { places } = store.get().open!.layout;
  for (let n = 0; n < 6; n++) store.undo();
  assert.deepEqual([marks(), can(at), store.get().open!.layout.places === places], [start, [false, true], true]);
  for (let n = 0; n < 6; n++) store.redo();
  assert.deepEqual([marks(), can(at)], [['v2- v3', 'v5', 'v1 v4'], [true, false]]);
  store.togglePick([]);
  store.toggleReject(['gone']);
  store.movePictures(['v1'], 'i3');
  store.undo();
  assert.deepEqual(marks(), ['v1 v2- v3', 'v4 v5', ''], 'what changes nothing is no step');
});

test('new items are told by their ids, in the order of their lines', async () => {
  const { store } = await open(two());
  const ids = store.addItems([line('Gấu'), line('Xe')]);
  assert.deepEqual(store.get().open!.items.slice(2).map(({ id, name }) => [id, name]), [[ids[0], 'Gấu'], [ids[1], 'Xe']]);
  assert.deepEqual([store.addItems([]), (await open(world())).store.addItems([line('Gấu')])], [[], []]);
});

test('a picture in the wrong row goes to the right one, and back with undo', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1', { state: 'picked', slot: 1 }), variant('v2')] }), item('i2')] }]));
  const { disk, store } = at;
  const rows = () => store.get().open!.items.map(({ variants }) => variants.map(({ id, state }) => `${id} ${state}`));
  store.movePictures(['v1'], 'i2');
  assert.deepEqual(rows(), [['v2 new'], ['v1 new']]);
  await store.flush();
  assert.deepEqual(disk.log, ['saveItems i1,i2']);
  assert.deepEqual([...disk.boards.get('a')!.items.values()].map(({ variants }) => variants.length), [1, 1]);
  store.undo();
  assert.deepEqual([rows(), can(at)], [[['v1 picked', 'v2 new'], []], [false, true]]);
  store.movePictures(['v1'], 'i1');
  store.movePictures(['v1'], 'gone');
  assert.deepEqual(can(at), [false, true]);
});

test('steps stay usable when somebody else changes the board, and one about something that is gone is skipped', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1')] }), item('i2'), item('i3')] }]));
  const { items } = at.disk.boards.get('a')!;
  at.store.editItem('i1', { name: 'Gấu' });
  at.store.togglePick(['v1']);
  at.store.removeItems(['i3']);
  at.store.editItem('i2', { name: 'Xe' });
  await at.store.flush();
  await outside(at.disk, () => {
    items.delete('i2');
    items.set('i1', { ...items.get('i1')!, note: 'Của bạn', variants: [...items.get('i1')!.variants, variant('v2')] });
  });
  assert.deepEqual([names(at), at.row('i1')!.note], [['Gấu'], 'Của bạn']);
  at.store.undo();
  assert.deepEqual(names(at), ['Gấu', 'Món i3']);
  at.store.undo(); at.store.undo();
  const { name, note, variants } = at.row('i1')!;
  assert.deepEqual([name, note, variants.map(({ state }) => state), can(at)], ['Món i1', 'Của bạn', ['new', 'new'], [false, true]]);
  await at.store.flush();
  assert.deepEqual([...items.values()].map((one) => [one.name, one.note, one.variants.length]), [['Món i1', 'Của bạn', 2], ['Món i3', '', 0]]);
});

test('when all that is left is about something that is gone, there is nothing to undo or to redo', async () => {
  for (const back of [false, true]) {
    const at = await open(two());
    at.store.editItem('i2', { name: 'Xe' });
    if (back) at.store.undo();
    await at.store.flush();
    await outside(at.disk, () => { at.disk.boards.get('a')!.items.delete('i2'); });
    assert.deepEqual(can(at), [!back, back]);
    if (back) at.store.redo(); else at.store.undo();
    assert.deepEqual([can(at), names(at)], [[false, false], ['Món i1']]);
  }
});

test('the list of boards follows the name and the rows of the open one', async () => {
  const { store } = await open(world([{ slug: 'a', items: [item('i1')] }, { slug: 'b' }]));
  const list = () => store.get().project!.boards.map(({ name, items }) => [name, items]);
  store.renameBoard('Mới');
  assert.deepEqual(list(), [['Mới', 1], ['b', 0]]);
  store.addItems([line('Xe')]);
  assert.deepEqual(list(), [['Mới', 2], ['b', 0]]);
});

test('while another window writes, an edit does nothing but one notice', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1', { variants: [variant('v1')] }), item('i2')] }], [style('mem', { refs: ['a.png'] })]));
  const { disk, store, texts } = at;
  const { layout } = store.get().open!;
  store.editItem('i2', { name: 'Xe' });
  await store.flush();
  disk.log.length = 0;
  disk.writer = false;
  disk.emit({ type: 'writer', writer: false });
  store.editItem('i1', { name: 'A' });
  assert.equal(texts().length, 1);
  store.removeItems(['i1']);
  store.addItems([line('Mới')]);
  store.setBoard({ variants: 5 });
  store.togglePick(['v1']);
  store.toggleReject(['v1']);
  store.movePictures(['v1'], 'i2');
  store.place({ v1: [500, 500] });
  store.renameBoard('B');
  store.undo();
  await store.createBoard('Mới');
  await store.deleteBoard('a');
  await store.createStyle('Mới');
  store.editStyle('mem', { rules: 'x' });
  await store.removeRef('mem', 'a.png');
  await store.addRefs('mem', [new File(['ảnh'], 'a.png')]);
  await store.dropPictures('i1', [new File(['ảnh'], 'a.png')]);
  const [said] = texts();
  await assert.rejects(store.makeRequest({ kind: 'items', items: ['i1'] }), { name: 'ApiError', message: said });
  await assert.rejects(store.makeRequest({ kind: 'new', text: 'gấu trúc' }), { name: 'ApiError', message: said });
  await assert.rejects(store.resumeRequests(['R001']), { name: 'ApiError', message: said });
  await assert.rejects(store.runExport(() => {}), { name: 'ApiError', message: said });
  await assert.rejects(store.dropOldExports(['1-1.png']), { name: 'ApiError', message: said });
  await settle();
  assert.deepEqual([names(at), can(at), store.get().open!.board.variants, disk.log], [['Món i1', 'Xe'], [true, false], 3, []]);
  assert.deepEqual([at.row('i1')!.variants[0]!.state, store.get().open!.layout], ['new', layout]);
  assert.deepEqual(store.get().project!.styles, [style('mem', { refs: ['a.png'] })]);
  assert.deepEqual(texts(), [said]);
  assert.match(said!, /Asset Board khác đang mở project này/);
  store.setView({ filter: 'todo' });
  assert.equal(store.get().view.filter, 'todo');
});
