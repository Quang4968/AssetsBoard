/** The number of a settled picture is its file name in the game: a picture settled on instead of another takes its number. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addVariants, apply, carry, invert, pick, reject, remove, type Change } from '../../src/core/board.ts';
import type { BoardFull } from '../../src/shared/types.ts';
import { board, item, picked, variant } from './sample.ts';

const three = () => ['x', 'y', 'z'].map((name) => variant(name));
/** The game needs so many pictures of a. */
const start = (wanted = 3) => board([item('a', { wanted, variants: three() }), item('b', { variants: [picked('w')] })]);
const run = (full: BoardFull, change: Change | null) => apply(full, change!);
const back = (full: BoardFull, change: Change | null) => apply(full, invert(change!));
/** "x1 y- z×": x is settled as number 1, y is new, z is turned down. */
const marks = (full: BoardFull, row = 0) =>
  full.items[row]!.variants.map(({ id, state, slot }) => id + (slot ?? { new: '-', rejected: '×', picked: '?' }[state])).join(' ');
/** The pictures a step names, in its order. */
const named = (change: Change | null | undefined) => (change?.type === 'place' ? change.pictures.map(({ id }) => id).join('') : '');

/** Does the steps one after the other and remembers them. "xy": both pictures at once. */
function play(from: BoardFull, ...steps: [typeof pick, string][]) {
  let full = from;
  const done = steps.map(([step, ids]) => { const change = step(full, [...ids]); full = run(full, change); return change; });
  return { full, done };
}
const after = (from: BoardFull, ...steps: [typeof pick, string][]) => marks(play(from, ...steps).full);

test('a settled picture gets the lowest free number, and one that is freed or turned down has none', () => {
  assert.equal(after(start(), [pick, 'y'], [pick, 'x']), 'x2 y1 z-');
  assert.equal(after(start(), [pick, 'y'], [pick, 'y'], [pick, 'x']), 'x1 y- z-', 'x instead of y');
  assert.equal(after(start(), [pick, 'x'], [pick, 'y'], [reject, 'x'], [pick, 'z']), 'x× y2 z1', 'y keeps its number');
  assert.equal(after(start(), [reject, 'x'], [pick, 'x']), 'x1 y- z-', 'settled and turned down replace each other');
  assert.equal(after(start(), [pick, 'x'], [reject, 'x'], [reject, 'x']), 'x- y- z-');
  assert.deepEqual([pick(start(), ['gone']), reject(start(), ['gone']), pick(start(), []), reject(start(), [])], [null, null, null, null]);
});

test('an item that needs one picture lets go of the one it had, and the new one takes its number', () => {
  const { full, done: [, trade] } = play(start(1), [pick, 'x'], [pick, 'z']);
  assert.deepEqual([marks(full), named(trade)], ['x- y- z1', 'xz'], 'one step for both');
  assert.equal(marks(back(full, trade)), 'x1 y- z-');
  assert.deepEqual(run(back(full, trade), trade), full);
  assert.equal(after(start(1), [pick, 'x'], [reject, 'x'], [pick, 'z']), 'x× y- z1', 'one that was turned down stays so');
  assert.equal(after(start(2), [pick, 'x'], [pick, 'y'], [pick, 'z']), 'x1 y2 z3', 'an item that needs two keeps what it has');

  // It needed more when these were settled, or two people settled at the same time.
  const many = board([item('a', { variants: [picked('x', 1), variant('z'), picked('y', 3)] })]);
  const last = play(many, [pick, 'z']);
  assert.equal(marks(last.full), 'x- z1 y-');
  assert.deepEqual(back(last.full, last.done[0]!), many);
});

test('of several versions of one item that needs one picture the last one named is settled on', () => {
  assert.deepEqual([after(start(1), [pick, 'xy']), after(start(1), [pick, 'yx'])], ['x- y1 z-', 'x1 y- z-']);
  assert.equal(named(play(start(1), [pick, 'xyz']).done[0]), 'z', 'the others are not touched');
  const { full } = play(start(1), [pick, 'x']);
  for (const both of ['xz', 'zx']) {
    const next = play(full, [pick, both]);
    assert.equal(marks(next.full), 'x- y- z1', 'the new one instead of the one it has, in whatever order they were chosen');
    assert.deepEqual(back(next.full, next.done[0]!), full);
  }
});

test('a mixed choice is settled as a whole, and freed when all of it is', () => {
  const mixed = play(start(), [pick, 'x'], [pick, 'yxz']);
  assert.deepEqual([marks(mixed.full), named(mixed.done[1])], ['x1 y2 z3', 'yz'], 'what is settled stays as it is');
  const freed = play(mixed.full, [pick, 'zxy']);
  assert.equal(marks(freed.full), 'x- y- z-');
  assert.deepEqual(back(freed.full, freed.done[0]!), mixed.full, 'each gets its own number back');
  assert.deepEqual(run(back(freed.full, freed.done[0]!), freed.done[0]!), freed.full);

  const down = play(start(), [pick, 'x'], [reject, 'y'], [reject, 'xyz']);
  assert.deepEqual([marks(down.full), named(down.done[2])], ['x× y× z×', 'xz']);
  assert.equal(marks(back(down.full, down.done[2]!)), 'x1 y× z-');
  assert.equal(after(down.full, [reject, 'zyx']), 'x- y- z-', 'and taken back when all of it was turned down');

  const across = play(start(1), [pick, 'xw']);
  assert.deepEqual([marks(across.full), marks(across.full, 1)], ['x1 y- z-', 'w1'], 'pictures of two items');
  assert.deepEqual([marks(play(across.full, [pick, 'wx']).full), marks(play(across.full, [pick, 'wx']).full, 1)], ['x- y- z-', 'w-']);
  assert.deepEqual(pick(start(), ['x', 'gone', 'x']), pick(start(), ['x']), 'one that is gone, and one named twice');
});

test('the better picture may also be settled first and the other one freed after it', () => {
  const one = play(start(2), [pick, 'x'], [pick, 'y'], [pick, 'z'], [pick, 'x']);
  assert.equal(marks(one.full), 'x- y2 z1', 'the game gets it under the name it knows');
  assert.equal(marks(back(one.full, one.done[3]!)), 'x1 y2 z3');
  assert.deepEqual(run(back(one.full, one.done[3]!), one.done[3]!), one.full);
  assert.equal(after(start(2), [pick, 'x'], [pick, 'y'], [pick, 'z'], [reject, 'x']), 'x× y2 z1');
  assert.equal(after(start(2), [pick, 'x'], [pick, 'y'], [pick, 'x']), 'x- y2 z-', 'number 1 waits for the next picture');

  const four = board([item('a', { wanted: 2, variants: [picked('x', 1), picked('y', 2), picked('z', 3), picked('v', 4)] })]);
  assert.equal(after(four, [pick, 'x']), 'x- y2 z3 v4', 'nothing moves while more are settled than needed');
  assert.equal(after(four, [pick, 'x'], [pick, 'y']), 'x- y- z1 v2');
  assert.equal(after(four, [pick, 'xy']), 'x- y- z1 v2', 'both at once');

  // More were needed when y was settled. What is done with another picture does not touch it.
  const few = board([item('a', { wanted: 2, variants: [variant('x'), picked('y', 4), variant('z')] })]);
  assert.deepEqual([after(few, [reject, 'x']), after(few, [pick, 'x'])], ['x× y4 z-', 'x1 y4 z-']);

  const all = play(start(2), [pick, 'xyz']).full;
  const away = carry(all, ['x'], 'b');
  assert.deepEqual([marks(run(all, away)), marks(run(all, away), 1)], ['y2 z1', 'w1 x-'], 'given to another item, too');
  assert.deepEqual(back(run(all, away), away), all);
});

test('undo gives a picture its number back, redo too', () => {
  const { full, done } = play(start(), [pick, 'x'], [pick, 'y'], [pick, 'x'], [pick, 'z']);
  assert.equal(marks(full), 'x- y2 z1');
  assert.deepEqual(done.map(named), ['x', 'y', 'x', 'z'], 'a step names only what it changes');
  const freed = back(full, done[3]!);
  assert.equal(marks(back(freed, done[2]!)), 'x1 y2 z-');
  const again = run(freed, done[3]!);
  assert.deepEqual(again, full);
  assert.equal(run(again, done[3]!), again, 'a second time changes nothing');

  const none = play(start(), [pick, 'x'], [pick, 'y'], [pick, 'x'], [pick, 'y']);
  const second = back(none.full, none.done[3]!);
  assert.equal(marks(second), 'x- y2 z-', 'its own number, not the lowest free one');
  assert.equal(back(second, none.done[3]!), second);
});

test('a step made on an older board never doubles a number or takes one away', () => {
  const settleX = pick(start(), ['x']);
  const other = play(start(), [pick, 'y'], [pick, 'z']).full;
  const both = run(other, settleX);
  assert.equal(marks(both), 'x3 y1 z2');
  assert.equal(marks(back(both, settleX)), 'x- y1 z2');
  const { full, done } = play(start(), [pick, 'x'], [pick, 'x'], [pick, 'y']);
  assert.equal(marks(back(full, done[1]!)), 'x2 y1 z-', 'the number x had belongs to y by now');
  assert.equal(run(board([item('b')]), settleX).items[0]!.variants.length, 0, 'the picture may be gone');

  // Freeing x gave z its number. Then another window freed z.
  const last = play(start(2), [pick, 'x'], [pick, 'y'], [pick, 'z'], [pick, 'x']);
  const without = run(last.full, pick(last.full, ['z']));
  assert.equal(marks(back(without, last.done[3]!)), 'x1 y2 z-', 'undo does not settle on z again');
  const traded = play(start(1), [pick, 'x'], [pick, 'z']);
  const free = run(traded.full, pick(traded.full, ['z']));
  assert.equal(marks(back(free, traded.done[1]!)), 'x1 y- z-', 'nor when z was settled instead of x');
});

test('pictures given to another item are new there, and undo puts them back as they were', () => {
  const { full } = play(start(), [pick, 'x'], [pick, 'y']);
  const change = carry(full, ['x', 'z'], 'b');
  const next = run(full, change);
  assert.deepEqual([marks(next), marks(next, 1)], ['y2', 'w1 x- z-'], 'both as one step, in the order they were named');
  assert.deepEqual(back(next, change), full);
  assert.deepEqual(run(back(next, change), change), next);
  assert.equal(run(next, change), next, 'a second time changes nothing');

  const more = run(addVariants(next, [{ itemId: 'a', variant: variant('v') }, { itemId: 'b', variant: variant('u') }]), pick(next, ['y']));
  const taken = run(more, pick(more, ['v']));
  assert.deepEqual([marks(back(taken, change)), marks(back(taken, change), 1)], ['x2 y- z- v1', 'w1 u-'], 'its number is taken by now, and what came since stays');
  assert.deepEqual(marks(run(back(taken, change), change), 1), 'w1 x- z- u-');
  const liked = run(next, pick(next, ['x']));
  assert.deepEqual([marks(back(liked, change)), marks(back(liked, change), 1)], ['y2 z-', 'w- x1'], 'one that somebody settled on there stays');
  assert.equal(named(carry(full, ['w', 'x'], 'b')), 'x', 'one that is there already is not touched');
  for (const [ids, to] of [['x', 'a'], ['x', 'gone'], ['w', 'b'], ['', 'b']] as const) assert.equal(carry(full, [...ids], to), null);
  assert.equal(carry(full, ['gone'], 'b'), null);
});

test('a picture that a conflict in Git left in two rows is in one again when it is given to the other', () => {
  const full = board([item('a', { variants: three() }), item('b', { variants: [picked('x'), picked('w', 2)] })]);
  const given = run(full, carry(full, ['x'], 'b'));
  assert.deepEqual([marks(given), marks(given, 1)], ['y- z-', 'x1 w2']);
});

test('a picture never gets lost on its way to an item that is gone', () => {
  const full = start();
  const there = carry(full, ['x', 'y'], 'b');
  const without = run(full, remove(full, ['b']));
  assert.equal(run(without, there), without);
  const given = run(full, there);
  const alone = run(given, remove(given, ['a']));
  assert.equal(back(alone, there), alone);
  assert.equal(marks(alone), 'w1 x- y-');
});
