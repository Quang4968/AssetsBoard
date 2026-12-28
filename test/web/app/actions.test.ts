/** What a person does with pictures and items from the canvas, a menu, a key or a card: what becomes of it, and what the person is told. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { board, browser, deskOn, files, picked, Thing } from './desk.ts';
import { bring, item, reader, request, settle, shot, variant } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });

test('settling on a picture says which item gave up the one it had, and offers to take it back', async () => {
  const { act, store, said, states } = await deskOn(board([
    item('i1', { name: 'Gấu bông', variants: [picked('v1'), variant('v2')] }), item('i2', { variants: [picked('v3'), variant('v4')] }),
    item('i3', { wanted: 2, variants: [picked('v5'), variant('v6')] }), item('i4', { variants: [variant('v7')] }),
  ]));
  act.settle(['v2']);
  assert.equal(states().slice(0, 22), 'v1 new, v2 picked, v3 ');
  assert.deepEqual(said(), ['“Gấu bông” chỉ cần một ảnh nên bản chốt trước được bỏ chốt. [undo]']);
  store.undo();
  assert.deepEqual([states().slice(0, 22), said()], ['v1 picked, v2 new, v3 ', []]);
  act.settle(['v2', 'v4', 'v6', 'v7']);
  assert.equal(states(), 'v1 new, v2 picked, v3 new, v4 picked, v5 picked, v6 picked, v7 picked');
  assert.deepEqual(said(), ['2 món chỉ cần một ảnh nên các bản chốt trước được bỏ chốt. [undo]']);
  // Freed again, and settled where nothing had to go: that can be seen.
  act.settle(['v2', 'v4', 'v6', 'v7']);
  act.settle(['v6', 'v7']);
  assert.deepEqual([states(), said()], ['v1 new, v2 new, v3 new, v4 new, v5 picked, v6 picked, v7 picked', []]);
  // Both of one item that needs one: the later one it is.
  act.settle(['v1', 'v2']);
  assert.deepEqual([states().slice(0, 17), said()], ['v1 new, v2 picked', ['“Gấu bông” chỉ cần một ảnh nên chỉ chốt một bản. [undo]']]);
  store.undo();
  act.settle(['v1', 'v2', 'v3', 'v4', 'v5']);
  assert.deepEqual([states().slice(0, 36), said()], ['v1 new, v2 picked, v3 new, v4 picked', ['2 món chỉ cần một ảnh nên chỉ chốt một bản cho mỗi món. [undo]']]);
});

test('of several versions an item that needs one keeps the last one named, and an item that needs more keeps them all', async () => {
  const three = (id: string) => [picked(`${id}1`), variant(`${id}2`), variant(`${id}3`)];
  const items = [item('i1', { name: 'Gấu bông', variants: three('v') }), item('i2', { wanted: 2, variants: three('w') })];
  const { act, store, said, states } = await deskOn(board(items));
  act.settle(['v3', 'v2']);
  assert.deepEqual([states().slice(0, 28), said()], ['v1 new, v2 picked, v3 new, w', ['“Gấu bông” chỉ cần một ảnh nên chỉ chốt một bản. [undo]']]);
  // The one it had is among them, so it is the other one that is new.
  act.settle(['v3', 'v2']);
  assert.deepEqual([states().slice(0, 28), said()], ['v1 new, v2 new, v3 picked, w', ['“Gấu bông” chỉ cần một ảnh nên chỉ chốt một bản. [undo]']]);
  store.undo(true);
  assert.deepEqual([states().slice(0, 28), said()], ['v1 new, v2 picked, v3 new, w', []]);
  act.settle(['w2', 'w3']);
  assert.deepEqual([states().slice(28), said()], ['1 picked, w2 picked, w3 picked', []], 'one more than it needs: the export says so');
});

test('turning pictures down says how many are gone from the canvas, unless they are still to be seen', async () => {
  const { act, store, said, states } = await deskOn(board([item('i1', { variants: [variant('v1'), variant('v2'), variant('v3', { state: 'rejected' })] })]));
  act.turnDown(['v1', 'v2']);
  assert.deepEqual([states(), said()], ['v1 rejected, v2 rejected, v3 rejected', ['Đã bỏ 2 ảnh khỏi canvas. [undo]']]);
  store.undo();
  assert.deepEqual([states(), said()], ['v1 new, v2 new, v3 rejected', []]);
  store.setView({ rejected: true });
  act.turnDown(['v1', 'v3']);
  assert.deepEqual([states(), said()], ['v1 rejected, v2 new, v3 rejected', []], 'the canvas shows them');
  act.turnDown(['v1', 'v3']);
  assert.deepEqual([states(), said()], ['v1 new, v2 new, v3 new', []], 'taken back');
});

test('what does nothing says nothing, and offers nothing to take back', async () => {
  const items = [item('i1', { variants: [picked('v1'), variant('v2')] }), item('i2')];
  const { act, store, said, tiles } = await deskOn(board(items, [request('R001', [shot('R001-s01', ['i2'])])]));
  store.editItem('i1', { name: 'Gấu' });
  const { open: before } = store.get();
  const waiting = tiles().filter(({ coming }) => coming).map(({ id }) => id);
  act.settle(waiting);
  act.turnDown(waiting);
  act.settle(['gone']);
  act.remove('gone');
  assert.deepEqual([store.get().open, said()], [before, []]);

  const looks = await deskOn(reader(board(items)));
  const { open: shown } = looks.store.get();
  looks.act.settle(['v2']);
  looks.act.turnDown(['v1']);
  looks.act.remove('i1');
  await looks.act.bring(files('a.png'), [0, 0]);
  assert.equal(await looks.act.ask({ kind: 'items', items: ['i1'] }), false);
  assert.deepEqual([looks.store.get().open, looks.said().length], [shown, 1]);
  assert.match(looks.said()[0]!, /chỉ xem được/);
});

test('an item that is removed is named, and comes back with the button', async () => {
  const { act, store, said } = await deskOn(board([item('i1', { name: 'Gấu bông' }), item('i2', { name: '' })]));
  act.remove('i1');
  assert.deepEqual([store.get().open!.items.length, said()], [1, ['Đã xoá “Gấu bông”. [undo]']]);
  store.undo();
  assert.equal(store.get().open!.items.length, 2);
  act.remove('i2');
  assert.deepEqual(said(), ['Đã xoá món thứ 2. [undo]']);
});

test('the pictures that arrows tie together, whichever of them one begins with', async () => {
  const made = (id: string, requestId: string, parent: string) => variant(`${requestId}-s01-1-mxzwjhc0`, { requestId, parent, file: `${id}.png` });
  const requests = [
    request('R001', [shot('R001-s01', ['i1'], { state: 'done', from: 'v1' })]),
    request('R002', [shot('R002-s01', ['i2'], { state: 'done', from: 'R001-s01-1-mxzwjhc0', also: ['v3'] })]),
    request('R003', [shot('R003-s01', ['i2'], { from: 'v3' })]),
  ];
  const items = [
    item('i1', { variants: [variant('v1'), made('a', 'R001', 'v1'), variant('v2')] }), item('i2', { variants: [variant('v3'), made('b', 'R002', 'R001-s01-1-mxzwjhc0')] }),
  ];
  const { act, tiles } = await deskOn(board(items, requests));
  const all = tiles().map(({ id }) => id).filter((id) => id !== 'v2');
  assert.equal(all.length, 5);
  for (const id of all) assert.deepEqual(act.family(id), all, id);
  assert.deepEqual([act.family('v2'), act.family('gone')], [['v2'], []]);
});

test('pictures are given to the item the person chooses, and only those that really go there are counted', async () => {
  browser('document', Object.assign(new EventTarget(), { createElement: () => new Thing() }));
  const items = [item('i1', { variants: [variant('v1'), variant('v2')] }), item('i2', { variants: [variant('v3')] }), item('i3')];
  const { act, row, said, words, press, store, tiles } = await deskOn(board(items, [request('R001', [shot('R001-s01', ['i2'])])]));
  const held = () => ['i1', 'i2', 'i3'].map((id) => row(id)!.variants.map((one) => one.id).join());
  const waiting = tiles().find(({ coming }) => coming)!.id;
  act.give(['v1', 'v2', 'v3', waiting]);
  assert.deepEqual([words()[0], words().filter((text) => text.startsWith('Món'))], ['Chuyển 3 ảnh sang món nào?', ['Món i1', 'Món i2', 'Món i3']]);
  await press('Món i2');
  assert.deepEqual([held(), said(), words()], [['', 'v3,v1,v2', ''], ['Đã chuyển 2 ảnh sang “Món i2”. [undo]'], []]);
  store.undo();
  assert.deepEqual([held(), said()], [['v1,v2', 'v3', ''], []]);
  act.give(['v1']);
  assert.deepEqual([words()[0], words().includes('Món i1'), words().includes('Món i2')], ['Chuyển ảnh sang món nào?', false, true], 'not to the one it is with');
  await press('Món i3');
  assert.deepEqual([held(), said()], [['v2', 'v3', 'v1'], ['Đã chuyển ảnh sang “Món i3”. [undo]']]);
  // Nothing goes there: its button would take back something else.
  store.editItem('i1', { note: 'gỗ' });
  act.give([waiting]);
  await press('Món i3');
  assert.deepEqual([held(), said()], [['v2', 'v3', 'v1'], []]);
});

test('chosen pictures lead to the box: to change them, for more of their items, or with the words they were asked for with', async () => {
  const requests = [request('R001', [shot('R001-s01', ['i1'], { state: 'done', wish: 'gấu đội mũ' })])];
  const own = [variant('v1'), variant('R001-s01-1-mxzwjhc0', { requestId: 'R001' })];
  const items = [item('i1', { name: 'Gấu', note: 'nâu', variants: own }), item('i2', { variants: [variant('v2')] })];
  const { act, asked, store } = await deskOn(board(items, requests));
  act.again(['v1', 'v2']);
  assert.deepEqual([asked.splice(0), store.get().view.chosen], [[['open', undefined, { isNew: false }], ['reveal', ['v1', 'v2']]], ['v1', 'v2']]);
  act.more(['v1', 'R001-s01-1-mxzwjhc0', 'v2']);
  assert.deepEqual(asked.splice(0), [['many', ['i1', 'i2']]]);
  act.words('v1');
  act.words('R001-s01-1-mxzwjhc0');
  assert.deepEqual(asked.filter(([what]) => what === 'open'), [['open', 'Gấu, nâu'], ['open', 'gấu đội mũ']]);
  assert.deepEqual(store.get().view.chosen, ['R001-s01-1-mxzwjhc0']);
});

test('going to an item shows its pictures, or its form while it has none to show', async () => {
  const [hidden, away] = ['v2', 'v3'].map((id) => variant(id, { state: 'rejected' }));
  const items = [item('i1', { variants: [variant('v1'), hidden!] }), item('i2'), item('i3', { variants: [away!] })];
  const { act, asked, store } = await deskOn(board(items, [request('R001', [shot('R001-s01', ['i1'])])]));
  act.show('i1');
  const [[what, ids]] = asked.splice(0) as [[string, string[]]];
  assert.deepEqual([what, ids.length, ids[0], store.get().view.chosen], ['look', 2, 'v1', ids]);
  for (const id of ['i2', 'i3']) {
    act.show(id);
    assert.deepEqual([asked, store.get().view.left, store.get().view.item], [[], 'items', id]);
  }
  store.setView({ rejected: true });
  act.show('i3');
  assert.deepEqual(asked, [['look', ['v3']]]);
});

test('pictures as models: they go to the style of the board, or the person is told to make one first', async () => {
  const disk = board([item('i1', { variants: [variant('v1'), variant('v2')] })], [], { styleId: 'mem' });
  for (const id of ['v1', 'v2']) disk.boards.get('a')!.pictures.set(`images/${id}.png`, new Blob([id]));
  const { act, store, said } = await deskOn(disk);
  await act.asModel(['v1', 'v2']);
  assert.deepEqual([store.get().view.right, store.get().project!.styles[0]!.refs.length, said()], ['style', 2, []]);
  assert.deepEqual(await Promise.all([...disk.refs.values()].map((blob) => blob.text())), ['v1 1024', 'v2 1024']);
  store.setBoard({ styleId: null });
  await act.asModel(['v1']);
  assert.match(said().join(), /^Board chưa dùng bộ phong cách nào/);
});

test('a picture that comes while its item is shown', async () => {
  // The id of the empty place is that of the picture, so what was chosen stays chosen.
  const { act, disk, store } = await deskOn(board([item('i1')], [request('R001', [shot('R001-s01', ['i1'])])]));
  act.show('i1');
  const { chosen } = store.get().view;
  await bring(disk, 'R001-s01.png', 'x');
  await settle();
  assert.deepEqual([chosen.length, store.get().view.chosen], [1, chosen]);
});
