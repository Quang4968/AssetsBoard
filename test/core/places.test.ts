/** A place on the canvas for every picture that nobody has put anywhere. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addVariants } from '../../src/core/board.ts';
import { arrange, NAME } from '../../src/core/arrange.ts';
import type { Box } from '../../src/core/box.ts';
import { frameOf, TILE, tilesOf, withPlaces, withRoomFor, type Tile } from '../../src/core/places.ts';
import { makeRequest, pictureId } from '../../src/core/request.ts';
import type { Ask, BoardFull, Id, Item, Layout, Request, Shot, Spot, Variant, VariantState } from '../../src/shared/types.ts';
import { timeOf } from '../speed.ts';
import { board, chance, item, LATER, request, shot, variant } from './sample.ts';

const isShown = ({ variant: picture }: Tile) => picture?.state !== 'rejected';
const placesOf = (full: BoardFull) => withPlaces(full).layout.places;
/** Pairs of frames that cover each other, or the name above the other; of those that were `new` at least one. */
function clashes(full: BoardFull, isNew: (id: Id) => boolean = () => true): string[] {
  const shown = tilesOf(full).filter(isShown).sort((a, b) => a.x - b.x);
  return shown.flatMap((a, i) => {
    const found: string[] = [];
    for (const b of shown.slice(i + 1)) {
      if (b.x >= a.x + a.w) break;
      if (a.y - NAME < b.y + b.h && b.y - NAME < a.y + a.h && (isNew(a.id) || isNew(b.id))) found.push(`${a.id} and ${b.id}`);
    }
    return found;
  });
}
/** Asked for at the time of the board, as the store does it. */
const asked = (full: BoardFull, ask: Ask): BoardFull => withPlaces({ ...full, requests: [...full.requests, makeRequest(full, ask, null, LATER)] });

test('a frame hugs its picture', () => {
  assert.deepEqual(frameOf(null), { w: TILE, h: TILE }, 'one that is still to come');
  assert.deepEqual([frameOf({ width: 400, height: 300 }), frameOf({ width: 1, height: 2 })], [{ w: 168, h: 131 }, { w: 94, h: 168 }]);
  assert.deepEqual([frameOf({ width: 4000, height: 10 }), frameOf({ width: 1, height: 900 })], [{ w: 168, h: 44 }, { w: 44, h: 168 }], 'a hand can take the flattest');
});

test('what lies on the canvas: every picture and every one to come, with what it was drawn from', () => {
  const made = request('R002kqvm', [
    shot('R002kqvm-s01', ['a'], 'done', { from: 'v1', also: ['w1'] }), shot('R002kqvm-s02', ['a'], 'waiting', { from: 'v1', also: ['w1'] }),
    shot('R002kqvm-s03', ['a', 'gone'], 'failed'), shot('R002kqvm-s04', ['b'], 'cancelled'),
  ]);
  const id = (n: number) => pictureId(made, made.shots[n]!, 0);
  const full = board([
    item('a', { variants: [variant('v1'), variant(id(0), { parent: 'v1', requestId: made.id }), variant('v3', { parent: 'v1', state: 'rejected' })] }),
    item('b', { variants: [variant('w1')] }), item('c'),
  ], {}, [made], { v1: [5, 6] });
  assert.deepEqual(tilesOf(full).map((tile) => [tile.id, tile.item.id, tile.row, tile.version, tile.variant?.id ?? null, tile.coming?.shot.state ?? null, tile.from]), [
    ['v1', 'a', 0, 1, 'v1', null, []], [id(0), 'a', 0, 2, id(0), null, ['v1', 'w1']], ['v3', 'a', 0, 3, 'v3', null, ['v1']],
    [id(1), 'a', 0, 4, null, 'waiting', ['v1', 'w1']], [id(2), 'a', 0, 5, null, 'failed', []], ['w1', 'b', 1, 1, 'w1', null, []],
  ]);
  const [first] = tilesOf(full);
  assert.deepEqual([first!.x, first!.y, first!.w, first!.h], [5, 6, 168, 131]);
});

test('a board that nobody has put in order looks as if it were ordered by item', () => {
  const redone = [variant('v1'), variant('v2', { parent: 'v1' }), variant('v3', { parent: 'v2' }), variant('v4', { parent: 'v1' })];
  const full = board([item('a', { variants: redone }), item('b', { variants: [variant('w1'), variant('w2')] }), item('c'), item('d', { variants: [variant('x1')] })]);
  assert.deepEqual(placesOf(full), { v1: [0, 0], v2: [226, 0], v3: [452, 0], v4: [678, 0], w1: [890, 0], w2: [1070, 0], x1: [0, 197] },
    'versions beside each other, not wherever there is room');
  const many = board(Array.from({ length: 90 }, (_, n) =>
    item(`i${n}`, { variants: [variant(`v${n}`, { height: 100 + n * 5 }), variant(`w${n}`, { parent: `v${n}` })] })));
  const frames = tilesOf(many).map(({ id, row, version, from, w, h }) => ({ id, group: row, version, from: from[0] ?? null, x: 0, y: 0, w, h }));
  assert.deepEqual(placesOf(many), Object.fromEntries(arrange('item', frames, true)));
  assert.deepEqual([placesOf(board([])), placesOf(board([item('a')]))], [{}, {}]);
});

test('pictures that were turned down leave no gaps: they come below everything', () => {
  const rows = (...hidden: Id[]) => ['a', 'b', 'c'].map((id) => item(id, { variants: [`${id}1`, `${id}2`, `${id}3`].map((one, n) =>
    variant(one, { parent: n ? `${id}1` : null, state: hidden.includes(one) ? 'rejected' : 'new' })) }));
  const full = withPlaces(board(rows('a1', 'b2', 'c1', 'c2', 'c3')));
  const { a1, b2, c1, c2, c3, ...seen } = full.layout.places;
  const without = (items: Item[]) => items.map((one) => ({ ...one, variants: one.variants.filter(({ id }) => id in seen) }));
  assert.deepEqual(seen, { ...placesOf(board(without(rows()))) }, 'as if they were not there');
  assert.deepEqual([a1, b2, c1, c2, c3], [[0, 209], [212, 209], [424, 209], [650, 209], [876, 209]]);
  assert.deepEqual(withPlaces({ ...full, items: rows() }).layout, full.layout, 'taken back they lie there');
});

test('new versions come beside what they are drawn from', () => {
  const full = board([item('a', { variants: [variant('v1')] }), item('b', { variants: [variant('w1')] })], { variants: 2 }, [], { v1: [100, 50], w1: [100, 900] });
  const tiles = (at: BoardFull) => tilesOf(at).filter(({ coming }) => coming).map(({ x, y }) => `${x},${y}`);
  const [one] = [asked(full, { kind: 'again', pictures: ['v1'], wish: 'x', together: false })];
  assert.deepEqual(tiles(one), ['352,50', '532,50'], 'to the right, where an arrow has room');
  assert.deepEqual(tiles(asked(one, { kind: 'again', pictures: ['v1'], wish: 'y', together: false })).slice(2), ['352,284', '532,284'], 'below the ones from before');
  assert.deepEqual(tiles(asked(full, { kind: 'again', pictures: ['v1', 'w1'], wish: 'x', together: false })), ['352,50', '532,50', '352,900', '532,900']);

  const near = board([item('a', { variants: [variant('v1')] }), item('b', { variants: [variant('w1')] })], { variants: 1 }, [], { v1: [0, 0], w1: [600, 120] });
  const both = asked(near, { kind: 'again', pictures: ['v1', 'w1'], wish: 'x', together: true });
  assert.deepEqual(tiles(both), ['852,0'], 'made of both: to the right of both, beside the top');
  assert.deepEqual(tiles(asked(near, { kind: 'again', pictures: ['w1'], wish: 'x', together: false })), ['852,120']);
});

test('more pictures of an item come beside those it has', () => {
  const own = (state: VariantState) => [variant('v1'), variant('v2', { state }), variant('v3')];
  const far: Layout['places'] = { v1: [0, 0], v2: [900, 400] };
  assert.deepEqual(placesOf(board([item('a', { variants: own('new') })], {}, [], far)).v3, [1092, 400], 'to the right of the last one');
  assert.deepEqual(placesOf(board([item('a', { variants: own('rejected') })], {}, [], far)).v3, [192, 0], 'not beside one that is hidden');
  const items = [item('a', { variants: [variant('v1', { state: 'rejected' }), variant('v2')] }), item('b', { variants: [variant('w1')] })];
  const hidden = board(items, {}, [], { v1: [500, 300], w1: [0, 900] });
  assert.deepEqual(placesOf(hidden).v2, [692, 300], 'but still where the item was when nothing else is left of it');
  const full = board([item('a', { variants: [variant('v1')] }), item('b', { variants: [variant('w1')] })], { variants: 1 }, [], { v1: [0, 0], w1: [212, 0] });
  const next = tilesOf(asked(full, { kind: 'items', items: ['a'] })).find(({ coming }) => coming)!;
  assert.ok(next.x + next.y < 500 && !clashes(asked(full, { kind: 'items', items: ['a'] })).length, `as near as there is room: ${next.x},${next.y}`);
});

test('new items come below everything, a large batch as wide as a screen', () => {
  const full = board([item('a', { variants: [variant('v1')] }), item('b'), item('c')], { variants: 2 }, [], { v1: [-300, 80], away: [0, 9000] });
  const spots = (at: BoardFull) => tilesOf(at).filter(({ coming }) => coming).map(({ x, y }) => `${x},${y}`);
  assert.deepEqual(spots(asked(full, { kind: 'items', items: ['b', 'c'] })), ['-300,289', '-120,289', '92,289', '272,289'], 'one that left the board takes no room');
  const many = board([item('a', { variants: [variant('v1')] }), ...Array.from({ length: 80 }, (_, n) => item(`i${n}`))], { variants: 2 }, [], { v1: [0, 0] });
  const next = tilesOf(asked(many, { kind: 'items', items: many.items.slice(1).map(({ id }) => id) })).filter(({ coming }) => coming);
  const [w, h] = [Math.max(...next.map((one) => one.x + one.w)), Math.max(...next.map((one) => one.y + one.h)) - Math.min(...next.map(({ y }) => y))];
  assert.ok(w / h > 1 && w / h < 3, `${w} x ${h}`);
});

test('a picture lies where its empty place was', () => {
  const full = asked(board([item('a'), item('b')], { variants: 1 }), { kind: 'items', items: ['a', 'b'] });
  const [made] = full.requests as [Request];
  const id = pictureId(made, made.shots[0]!, 1);
  const came = addVariants({ ...full, requests: [{ ...made, shots: [{ ...made.shots[0]!, state: 'done' }] }] }, [{ itemId: 'b', variant: variant(id) }]);
  assert.equal(withPlaces(came), came, 'nothing to do');
  const at = (board: BoardFull) => tilesOf(board).filter((tile) => tile.id === id).map(({ x, y }) => [x, y]);
  assert.deepEqual(at(came), at(full));
});

test('pictures that come back get another place only when something came to theirs since they were seen', () => {
  const rows = (state: VariantState, places: Layout['places']) => withPlaces(board([
    item('a', { variants: [variant('v1', { state }), variant('v2', { state }), variant('v3')] }), item('b', { variants: [variant('w1'), variant('w2')] }),
  ], {}, [], places));
  const were: Layout['places'] = { v1: [0, 0], v2: [400, 0], v3: [800, 0], w1: [0, 600], w2: [420, 30] };
  const comes = (places: Layout['places'], seen?: Layout['places']) => withRoomFor(rows('rejected', places), rows('new', places), seen && rows('new', seen)).layout.places;
  assert.deepEqual(comes(were, were), were, 'v2 lay on w2 before');
  const unseen = rows('new', were);
  unseen.items[1]!.variants[1] = variant('w2', { state: 'rejected' });
  assert.equal(withRoomFor(rows('rejected', were), rows('new', were), unseen).layout.places.v2, undefined, 'what it lay on was not to be seen then');
  const moved: Layout['places'] = { ...were, w1: [30, 0] };
  const { v1, ...others } = moved;
  assert.deepEqual([comes(moved, were), v1], [others, [0, 0]], 'its place is given up, all others stay');
  const { v2, ...free } = others;
  assert.deepEqual([comes(moved), v2], [free, [400, 0]], 'nobody knows how they lay');
  const full = withPlaces(withRoomFor(rows('rejected', moved), rows('new', moved)));
  assert.deepEqual([clashes(full), full.layout.places.v3, full.layout.places.w1], [[], [800, 0], [30, 0]], 'each of them finds one of its own');

  // What is seen already, what is turned down, and what is not there any more.
  const next = rows('new', moved);
  assert.equal(withRoomFor(next, next), next, 'nothing came back');
  assert.equal(withRoomFor(rows('new', moved), rows('rejected', moved)).layout.places.v1, moved.v1);
  const gone: BoardFull = { ...next, items: next.items.slice(1) };
  assert.equal(withRoomFor(rows('rejected', moved), gone), gone, 'the item was taken off the board meanwhile');
  assert.deepEqual(clashes(withPlaces(withRoomFor(gone, next, rows('new', were)))), ['v2 and w2'], 'it is back with all of its pictures');
});

const STATES: VariantState[] = ['new', 'new', 'picked', 'rejected'];

/**
 * Whatever a board may hold: pictures of every shape in long rows of new versions, some of them turned down, some whose origin is gone or
 * that name each other, requests in every state, items with nothing.
 */
function someBoard(random: (below: number) => number): BoardFull {
  const ids: Id[] = [];
  const items: Item[] = Array.from({ length: random(14) }, (_, n) => {
    const variants: Variant[] = [];
    for (let k = random(6); k > 0; k--) {
      const id = `v${ids.length}`;
      const parent = [null, variants.at(-1)?.id ?? null, ids[random(ids.length || 1)] ?? null, 'gone', `v${ids.length + 1}`, id][random(6)]!;
      const state = STATES[random(4)]!;
      ids.push(id);
      variants.push(variant(id, { parent, state, slot: state === 'picked' ? variants.length + 1 : null, width: 1 + random(900), height: 1 + random(900) }));
    }
    return item(`i${n}`, { variants });
  });
  const some = () => ids[random(ids.length || 1)] ?? 'gone';
  const shots = (id: Id): Shot[] => Array.from({ length: random(5) }, (_, k) => {
    const on = [...new Set(Array.from({ length: 1 + random(3) }, () => `i${random(items.length + 2)}`))];
    const from = random(2) ? some() : null;
    const state = (['waiting', 'waiting', 'failed', 'cancelled'] as const)[random(4)]!;
    return shot(`${id}-s0${k + 1}`, on, state, { from, also: from && random(2) ? [some(), some()] : [] });
  });
  const requests = Array.from({ length: random(4) }, (_, n) => request(`R00${n + 1}`, shots(`R00${n + 1}`)));
  const full = board(items, {}, requests);
  // Some have a place already, and a hand may have put them on each other.
  const share = random(4);
  const places = tilesOf(full).filter(() => random(3) < share).map(({ id }): [Id, Spot] => [id, [random(1800) - 400, random(1200) - 300]]);
  return { ...full, layout: { ...full.layout, places: Object.fromEntries(places) } };
}

test('whatever is on a board: everything gets a place, nothing that has one is moved, and nothing new covers anything', () => {
  const random = chance(31);
  let placed = 0;
  for (let round = 0; round < 1000; round++) {
    const full = someBoard(random);
    const before = full.layout.places;
    const next = withPlaces(full);
    const { places } = next.layout;
    const tiles = tilesOf(next);
    assert.deepEqual(Object.keys(places).sort(), [...new Set([...Object.keys(before), ...tiles.map(({ id }) => id)])].sort());
    for (const [id, at] of Object.entries(before)) assert.equal(places[id], at, 'it stays where it lies');
    assert.ok(Object.values(places).flat().every(Number.isInteger));
    assert.deepEqual(clashes(next, (id) => !before[id]), [], `round ${round}`);
    assert.deepEqual({ ...next, layout: full.layout }, full);
    assert.equal(withPlaces(next), next, 'nothing is left to do');
    if (Object.keys(places).length === Object.keys(before).length) assert.equal(next, full);

    // On another machine the same files are read into other objects, and their places are in another order.
    const there = structuredClone(full);
    there.layout.places = Object.fromEntries(Object.entries(there.layout.places).reverse());
    assert.deepEqual(withPlaces(there).layout.places, places);
    placed += tiles.length - Object.keys(before).length;
  }
  assert.ok(placed > 9000, `${placed}`);
});

test('a new version stands near what it was drawn from, also on a full canvas', () => {
  const random = chance(32);
  for (let round = 0; round < 40; round++) {
    const some = (n: number) => Array.from({ length: 1 + random(3) }, (_, k) => variant(`v${n}x${k}`, { width: 1 + random(900), height: 1 + random(900) }));
    const items = Array.from({ length: 40 }, (_, n) => item(`i${n}`, { variants: some(n) }));
    const full = withPlaces(board(items, { variants: 1 }));
    const [one] = tilesOf(full).toSpliced(0, random(60));
    const tiles = tilesOf(asked(full, { kind: 'again', pictures: [one!.id], wish: 'x', together: false }));
    const [from, to] = [tiles.find(({ id }) => id === one!.id)!, tiles.find(({ coming }) => coming)!];
    const middle = ({ x, y, w, h }: Box) => [x + w / 2, y + h / 2] as const;
    const [[ax, ay], [bx, by]] = [middle(from), middle(to)];
    assert.ok(Math.hypot(ax - bx, ay - by) < 1400, `${ax},${ay} to ${bx},${by}`);
  }
});

test('quick for a very large board', () => {
  // 300 items with five pictures, each drawn from the one before.
  const five = (n: number) => Array.from({ length: 5 }, (_, k) => variant(`v${n}x${k}`, k ? { parent: `v${n}x${k - 1}`, requestId: `R${100 + (n % 60)}` } : {}));
  const items = Array.from({ length: 300 }, (_, n) => item(`i${n}`, { variants: five(n) }));
  const shots = (id: Id) => Array.from({ length: 25 }, (_, k) => shot(`${id}-s${10 + k}`, ['i0'], 'done'));
  const requests = Array.from({ length: 60 }, (_, n) => request(`R${100 + n}`, shots(`R${100 + n}`)));
  const time = <T>(what: string, run: () => T, most = 1500): T => {
    let result: T;
    const ms = timeOf(() => { result = run(); });
    console.log(`    ${what}: ${ms.toFixed(1)} ms`);
    assert.ok(ms < most, `${what} took ${ms} ms`);
    return result!;
  };
  const full = time('a place for 1500 pictures', () => withPlaces(board(items, { variants: 2 }, requests)));
  assert.equal(Object.keys(full.layout.places).length, 1500);
  time('all of them have one', () => withPlaces(full));
  time('the tiles of 1500 pictures', () => tilesOf(full));
  const next = time('600 more of them on a full canvas', () => asked(full, { kind: 'items', items: items.map(({ id }) => id) }));
  assert.equal(Object.keys(next.layout.places).length, 2100);
  assert.deepEqual(clashes(next), []);
});
