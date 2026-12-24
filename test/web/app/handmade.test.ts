/** A version that a person makes out of a picture by hand is one step, whatever else goes on: other steps, pictures that come, another window. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tilesOf } from '../../../src/core/places.ts';
import type { Id, Pixels } from '../../../src/shared/types.ts';
import { bring, item, open, outside, request, settle, shot, style, variant, world, type World } from './fake.ts';

/** As the picture worker of the tests takes them: every sign of the text is a pixel. */
const pixels = (text: string): Pixels => ({ data: new Uint8ClampedArray(new TextEncoder().encode(text)), width: text.length, height: 1 });
const settled = (id: Id, slot: number) => variant(id, { state: 'picked', slot });
/** The game needs three of i1 and has them. */
const three = () => world([{
  slug: 'a', items: [item('i1', { wanted: 3, variants: [settled('v1', 1), settled('v2', 2), settled('v3', 3)] }), item('i2')],
  requests: [request('R001', [shot('R001-s01', ['i1'])])], board: { styleId: 'mem' },
}], [style('mem', { refs: ['a.png'] })]);
type Page = Awaited<ReturnType<typeof open>>;
/** "v1 1, v2 -, n 2": n is the version that was made by hand, r a picture that was drawn. */
const states = ({ store }: Page, own?: Id) => store.get().open!.items.map(({ variants }) =>
  variants.map(({ id, slot, state }) => `${id === own ? 'n' : id.replace(/^R.*/, 'r')} ${slot ?? (state === 'rejected' ? 'x' : '-')}`).join(', ')).join(' | ');
const names = ({ store }: Page) => store.get().open!.items.map(({ name }) => name);
/** The next call of this kind waits until it is let go. */
const holding = (disk: World, call: string) => {
  let go = () => {};
  disk.before = (name) => (name.startsWith(call) ? new Promise<void>((done) => { go = () => { disk.before = () => undefined; done(); }; }) : undefined);
  return () => go();
};

test('the new version takes the place and the number of the old one, its files are there first, and one undo takes it back', async () => {
  const at = await open(three());
  const { store, disk } = at;
  const own = await store.addTouchedUp('v2', pixels('đỏ'), true);
  assert.deepEqual(disk.log, [`putPicture images ${own}.png`, `putPicture thumbs ${own}.png`, 'saveItems i1', 'saveLayout a']);
  assert.equal(states(at, own), 'v1 1, v2 -, v3 3, n 2 | ');
  const { from, x } = tilesOf(store.get().open!).find(({ id }) => id === own)!;
  assert.deepEqual([from, x > tilesOf(store.get().open!)[1]!.x], [['v2'], true]);
  store.undo();
  assert.equal(states(at), 'v1 1, v2 2, v3 3 | ');
  store.redo();
  assert.deepEqual([states(at, own), store.get().canRedo], ['v1 1, v2 -, v3 3, n 2 | ', false]);
});

test('a part that was cut out lies beside its picture, which stays settled', async () => {
  const at = await open(three());
  const { store, disk } = at;
  const { pictures } = disk.boards.get('a')!;
  pictures.set('images/v1.png', new Blob(['nơ xanh']));
  const own = await store.cropPicture('v1', { left: 1, top: 0, right: 3, bottom: 1 });
  assert.equal(states(at, own), 'v1 1, v2 2, v3 3, n - | ');
  assert.deepEqual([await pictures.get(`images/${own}.png`)!.text(), at.row('i1')!.variants.at(-1)!.parent], ['nơ xanh 1,0,3,1', 'v1']);
  store.undo();
  assert.equal(states(at), 'v1 1, v2 2, v3 3 | ');
});

test('an undo while it is still on its way is meant for it, and not for the step before', async () => {
  const at = await open(three());
  const { store, disk } = at;
  store.editItem('i2', { name: 'Xe' });
  const go = holding(disk, 'putPicture');
  const adding = store.addTouchedUp('v2', pixels('đỏ'), true);
  await settle();
  store.undo();
  assert.deepEqual([states(at), names(at)[1]], ['v1 1, v2 2, v3 3 | ', 'Xe'], 'nothing is taken back before it is there');
  go();
  await adding;
  await settle();
  assert.deepEqual([states(at), names(at)[1], store.get().canRedo], ['v1 1, v2 2, v3 3 | ', 'Xe', true]);
  store.undo();
  assert.equal(names(at)[1], 'Món i2');
});

test('typing goes on in a step of its own, and what is no step of a board is taken back in its turn', async () => {
  const at = await open(three());
  const { store } = at;
  store.editItem('i2', { name: 'X' });
  const own = await store.addTouchedUp('v2', pixels('đỏ'), true);
  store.editItem('i2', { name: 'Xe' });
  await store.removeRef('mem', 'a.png');
  const refs = () => store.get().project!.styles[0]!.refs.length;
  const now = () => [names(at)[1], states(at, own).includes('n 2'), refs()];
  assert.deepEqual(now(), ['Xe', true, 0]);
  const seen = [0, 1, 2, 3].map(() => { store.undo(); return now(); });
  assert.deepEqual(seen, [['Xe', true, 1], ['X', true, 1], ['X', false, 1], ['Món i2', false, 1]]);
});

test('pictures that come meanwhile stay, also when the item is off the board while they come', async () => {
  const at = await open(three());
  const { store, disk } = at;
  const own = await store.addTouchedUp('v2', pixels('đỏ'), true);
  store.removeItems(['i1']);
  await bring(disk, 'R001-s01.png', 'x');
  assert.equal(states(at, own), '');
  store.undo();
  assert.equal(states(at, own), 'v1 1, v2 -, v3 3, n 2, r - | ');
  store.undo();
  assert.equal(states(at, own), 'v1 1, v2 2, v3 3, r - | ');
  store.redo();
  assert.equal(states(at, own), 'v1 1, v2 -, v3 3, r -, n 2 | ');
});

test('what another window thought of the pictures since counts', async () => {
  const at = await open(three());
  const { store, disk } = at;
  const own = await store.addTouchedUp('v2', pixels('đỏ'), true);
  await outside(disk, () => {
    const { items } = disk.boards.get('a')!;
    const old = items.get('i1')!;
    items.set('i1', { ...old, variants: old.variants.map((one) => (one.id === 'v2' ? { ...one, state: 'rejected' } : one)) });
  });
  assert.equal(states(at, own), 'v1 1, v2 x, v3 3, n 2 | ');
  store.undo();
  assert.equal(states(at, own), 'v1 1, v2 x, v3 3 | ');
  store.redo();
  assert.equal(states(at, own), 'v1 1, v2 x, v3 3, n 2 | ');
});

test('the picture is taken off the board while somebody works on it: the work is refused with a sentence, and nothing is left behind', async () => {
  const at = await open(three());
  const { store, disk } = at;
  const go = holding(disk, 'putPicture');
  const adding = store.addTouchedUp('v2', pixels('đỏ'), true);
  await settle();
  store.removeItems(['i1']);
  go();
  await assert.rejects(adding, { message: 'Ảnh này không còn trên board nên không làm tiếp được.' });
  await settle();
  store.undo();
  assert.equal(states(at), 'v1 1, v2 2, v3 3 | ');
});
