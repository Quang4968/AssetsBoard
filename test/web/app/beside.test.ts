/** What is no step of a board and is taken back all the same: references of a style, and another style for the board. And what the button of a notice takes back. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bring, item, open, outside, request, settle, shot, style, variant, world, type World } from './fake.ts';

const project = () => world([
  { slug: 'a', items: [item('i1', { variants: [variant('v1')] }), item('i2')], board: { styleId: 'mem' }, requests: [request('R001', [shot('R001-s01', ['i2'])])] },
  { slug: 'b', items: [item('i1')], board: { styleId: 'mem' } },
], [style('mem', { refs: ['a.png', 'b.png'] }), style('cung')]);
type Page = Awaited<ReturnType<typeof open>>;
const can = ({ store }: Page) => [store.get().canUndo, store.get().canRedo];
const refs = ({ store }: Page) => store.get().project!.styles.find(({ id }) => id === 'mem')!.refs;
const names = ({ store }: Page) => store.get().open!.items.map(({ name, variants }) => `${name} ${variants.length}`);
const said = ({ store }: Page) => store.get().notices.map(({ text, undoes }) => (undoes ? `${text} [undo]` : text));
const files = (...texts: string[]) => texts.map((text) => new File([text], `${text}.png`));
const TAKEN_OFF = 'Đã bỏ một ảnh mẫu khỏi bộ phong cách. [undo]';
const NOTHING_LEFT = 'Việc đó vừa được đổi ở cửa sổ khác nên không còn gì để hoàn tác.';
/** The next picture stays on its way until it is let go. */
function hold(disk: World) {
  const way = { go: () => {} };
  disk.after = (call) => (call.startsWith('putPicture thumbs') ? new Promise<void>((done) => { way.go = done; }) : undefined);
  return way;
}

test('a reference that was taken off comes back to its place, with the button or with an undo, and the step before it is next', async () => {
  for (const last of [true, false]) {
    const at = await open(project());
    const { store, disk } = at;
    store.editItem('i1', { name: 'Gấu' });
    await store.removeRef('mem', 'a.png');
    assert.deepEqual([refs(at), said(at), can(at)], [['b.png'], [TAKEN_OFF], [true, false]]);
    store.undo(last);
    assert.deepEqual([refs(at), said(at), names(at)[0], can(at)], [['a.png', 'b.png'], [], 'Gấu 1', [true, false]]);
    await store.flush();
    assert.deepEqual(disk.styles.get('mem')!.refs, ['a.png', 'b.png']);
    store.undo();
    assert.deepEqual([names(at)[0], can(at)], ['Món i1 1', [false, true]]);
  }
});

test('nothing else was done yet: it can be taken back, once', async () => {
  const at = await open(project());
  await at.store.removeRef('mem', 'b.png');
  assert.deepEqual(can(at), [true, false]);
  at.store.undo();
  assert.deepEqual([refs(at), can(at)], [['a.png', 'b.png'], [false, false]]);
  at.store.undo();
  assert.deepEqual([refs(at), said(at)], [['a.png', 'b.png'], []]);
});

test('references that were added go together, the ones from before stay', async () => {
  const at = await open(project());
  await at.store.removeRef('mem', 'a.png');
  await at.store.addRefs('mem', files('một', 'hai'));
  assert.deepEqual([refs(at).length, said(at)], [3, []], 'what the notice offers is not the last thing any more');
  at.store.undo();
  assert.deepEqual([refs(at), can(at)], [['b.png'], [true, false]]);
  at.store.undo();
  assert.deepEqual([refs(at), can(at)], [['a.png', 'b.png'], [false, false]], 'and then what was taken off before');
});

test('another style for the board, and back', async () => {
  const at = await open(project());
  const used = () => at.store.get().open!.board.styleId;
  at.store.setBoard({ styleId: 'cung' });
  at.store.setBoard({ variants: 5 });
  at.store.undo();
  assert.deepEqual([used(), at.store.get().open!.board.variants, can(at)], ['mem', 5, [false, false]]);
  at.store.setBoard({ styleId: 'mem' });
  assert.deepEqual(can(at), [false, false], 'it had that one');
  at.store.setBoard({ styleId: null });
  at.store.undo();
  assert.equal(used(), 'mem');
});

test('a new style is that of the board at once, and an undo goes back to the one before', async () => {
  const at = await open(project());
  const styles = () => [at.store.get().project!.styles.length, at.store.get().open!.board.styleId === 'mem'];
  const [before] = styles();
  await at.store.createStyle('Mới');
  assert.deepEqual([styles(), can(at)], [[Number(before) + 1, false], [true, false]]);
  at.store.undo();
  assert.deepEqual([styles(), can(at)], [[Number(before) + 1, true], [false, false]], 'the style itself stays for later');
});

test('what was done last is taken back first, also letters that follow at once', async () => {
  const at = await open(project());
  const { store } = at;
  store.editItem('i1', { name: 'G' });
  await store.removeRef('mem', 'a.png');
  store.editItem('i1', { name: 'Gấu' });
  assert.deepEqual(said(at), [], 'the button would take back the name');
  const seen = [];
  for (let n = 0; n < 3; n++) { store.undo(); seen.push([names(at)[0], refs(at).length, store.get().canUndo]); }
  assert.deepEqual(seen, [['G 1', 1, true], ['G 1', 2, true], ['Món i1 1', 2, false]]);
});

test('too many steps later it is forgotten, and then nothing is left to take back', async () => {
  const at = await open(project());
  const { store } = at;
  store.editItem('i1', { name: 'Gấu' });
  await store.removeRef('mem', 'a.png');
  for (let n = 0; n < 100; n++) store.editItem(n % 2 ? 'i1' : 'i2', { note: `${n}` });
  for (let n = 0; n < 100; n++) store.undo();
  assert.deepEqual([can(at), names(at)[0], refs(at)], [[false, true], 'Gấu 1', ['b.png']]);
});

test('with another board open the undo is about that board', async () => {
  const at = await open(project());
  const { store } = at;
  store.setBoard({ styleId: 'cung' });
  await store.removeRef('mem', 'a.png');
  await store.openBoard('b');
  assert.deepEqual([said(at), can(at)], [[], [false, false]]);
  store.editItem('i1', { name: 'Gấu' });
  store.undo(); store.undo();
  assert.deepEqual([names(at), refs(at), store.get().open!.board.styleId], [['Món i1 0'], ['b.png'], 'mem']);
  await store.openBoard('a');
  store.undo();
  assert.deepEqual([store.get().open!.board.styleId, refs(at)], ['cung', ['b.png']], 'too long ago');
});

test('the button of a notice takes back that very thing or nothing, an undo goes on to the step before', async () => {
  for (const last of [true, false]) {
    const at = await open(project());
    const { store, disk } = at;
    store.editItem('i1', { name: 'Gấu' });
    await store.removeRef('mem', 'a.png');
    await outside(disk, () => { disk.styles.set('mem', style('mem', { refs: ['b.png', 'a.png'] })); });
    assert.deepEqual(refs(at), ['b.png', 'a.png'], 'another window was faster');
    store.undo(last);
    assert.deepEqual([names(at)[0], said(at)], last ? ['Gấu 1', [NOTHING_LEFT]] : ['Món i1 1', []]);

    store.editItem('i1', { name: 'Gấu' });
    store.removeItems(['i2']);
    store.notify('info', 'Đã xoá “Món i2”.', { undoes: true });
    await store.flush();
    const { items } = disk.boards.get('a')!;
    await outside(disk, () => { items.set('i2', item('i2', { rank: 'n9' })); });
    assert.equal(names(at).length, 2, 'it is back');
    store.undo(last);
    assert.deepEqual([names(at)[0], said(at)], last ? ['Gấu 1', [NOTHING_LEFT]] : ['Món i1 1', []]);
  }
});

test('while pictures are being added an undo means them, but the button of a notice what it names', async () => {
  const start = async () => {
    const at = await open(project());
    at.store.editItem('i1', { name: 'Gấu' });
    return { at, store: at.store, way: hold(at.disk) };
  };
  for (const last of [true, false]) {
    const { at, store, way } = await start();
    await store.removeRef('mem', 'a.png');
    const adding = store.dropPictures('i1', files('một'));
    await settle();
    store.undo(last);
    way.go();
    await adding;
    assert.deepEqual([refs(at).length, names(at)[0]], last ? [2, 'Gấu 2'] : [1, 'Gấu 1']);
    if (last) continue;
    store.undo();
    assert.deepEqual([refs(at).length, names(at)[0]], [2, 'Gấu 1'], 'then the reference');
  }
  // The same with a step, and with a reference that is taken off while they are on their way.
  const one = await start();
  one.store.removeItems(['i2']);
  let adding = one.store.dropPictures('i1', files('một'));
  await settle();
  one.store.undo(true);
  assert.equal(names(one.at).length, 2);
  one.way.go();
  await adding;
  assert.deepEqual(names(one.at), ['Gấu 2', 'Món i2 0']);

  const other = await start();
  adding = other.store.dropPictures('i1', files('một'));
  await settle();
  await other.store.removeRef('mem', 'a.png');
  other.store.undo();
  assert.equal(refs(other.at).length, 2);
  other.way.go();
  await adding;
  assert.equal(names(other.at)[0], 'Gấu 2');
});

test('while another window writes, an undo changes no style', async () => {
  const at = await open(project());
  await at.store.removeRef('mem', 'a.png');
  await at.store.flush();
  at.disk.writer = false;
  at.disk.emit({ type: 'writer', writer: false });
  at.store.undo();
  await settle();
  assert.deepEqual([refs(at), said(at).length], [['b.png'], 1]);
  assert.match(said(at)[0]!, /chỉ xem được/);
});

test('a picture that comes for an item off the board changes nothing about the order', async () => {
  const at = await open(project());
  at.store.removeItems(['i2']);
  await at.store.removeRef('mem', 'a.png');
  await bring(at.disk, 'R001-s01.png', 'x');
  at.store.undo();
  assert.deepEqual([refs(at).length, names(at).length], [2, 1]);
  at.store.undo();
  assert.deepEqual([names(at), can(at)], [['Món i1 1', 'Món i2 1'], [false, true]]);
});
