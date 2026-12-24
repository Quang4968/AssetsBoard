/** A version that a person made out of a picture, settled in its place, and what undo and redo do after others have judged either of the two. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addVariants, apply, bringVersion, carry, invert, pick, reject, remove, type Change } from '../../src/core/board.ts';
import type { BoardFull, Id } from '../../src/shared/types.ts';
import { board, item, picked, variant } from './sample.ts';

const run = (full: BoardFull, change: Change | null) => apply(full, change!);
const back = (full: BoardFull, change: Change | null) => apply(full, invert(change!));
/** "a: x1 y- z×, b: w1": x is settled as number 1, y is new, z is turned down. */
const marks = (full: BoardFull) => full.items.map(({ id, variants }) =>
  `${id}: ${variants.map((one) => one.id + (one.slot ?? { new: '-', rejected: '×', picked: '?' }[one.state])).join(' ')}`).join(', ');
/** Three of a are settled, the game needs three. */
const start = () => board([item('a', { wanted: 3, variants: [picked('x', 1), picked('y', 2), picked('z', 3)] }), item('b', { variants: [picked('w')] })]);
const hand = (from: Id) => variant('n', { parent: from });

test('the new version is settled under the number of the one it was made from', () => {
  const full = start();
  const change = bringVersion(full, 'y', hand('y'), true);
  const next = run(full, change);
  assert.equal(marks(next), 'a: x1 y- z3 n2, b: w1');
  assert.deepEqual([back(next, change), run(back(next, change), change)], [full, next], 'one step for all of it');
  assert.ok(run(next, change) === next && next.items[1] === full.items[1] && next.board === full.board, 'a second time changes nothing, nor does it touch another file');
  assert.equal(marks(run(full, bringVersion(full, 'y', hand('y'), false))), 'a: x1 y2 z3 n-, b: w1', 'only beside it when that was not asked for');
  const gap = board([item('a', { wanted: 3, variants: [variant('x'), picked('y', 2)] })]);
  assert.equal(marks(run(gap, bringVersion(gap, 'y', hand('y'), true))), 'a: x- y- n2', 'its number, though a lower one is free');
  const loose = run(full, pick(full, ['y']));
  assert.equal(marks(run(loose, bringVersion(loose, 'y', hand('y'), true))), 'a: x1 y- z3 n-, b: w1', 'one that is not settled has no place to give');
  assert.deepEqual([bringVersion(full, 'gone', hand('gone'), true), bringVersion(next, 'x', hand('x'), true)], [null, null], 'its picture is gone, or it is there already');
});

test('taken back and done again, it leaves alone whatever somebody judged anew since', () => {
  const full = start();
  const change = bringVersion(full, 'y', hand('y'), true);
  const next = run(full, change);
  /** What another window did meanwhile: what is there after an undo, and after a redo of that. */
  const after = (...steps: ((at: BoardFull) => Change | null)[]) => {
    const undone = back(steps.reduce((at, step) => run(at, step(at)), next), change);
    return [marks(undone), marks(run(undone, change))];
  };
  assert.deepEqual(after((at) => reject(at, ['n'])), ['a: x1 y2 z3, b: w1', 'a: x1 y- z3 n2, b: w1'], 'the new one goes whatever was thought of it');
  assert.deepEqual(after((at) => reject(at, ['y'])), ['a: x1 y× z3, b: w1', 'a: x1 y× z3 n2, b: w1'], 'the old one was turned down and stays so');
  assert.deepEqual(after((at) => pick(at, ['n']), (at) => pick(at, ['y'])), ['a: x1 y2 z3, b: w1', 'a: x1 y- z3 n2, b: w1'], 'back by hand already');
  assert.deepEqual(after((at) => carry(at, ['n'], 'b')), ['a: x1 y2 z3, b: w1', 'a: x1 y- z3 n2, b: w1'], 'wherever the new one is');
  assert.deepEqual(after((at) => carry(at, ['y'], 'b')), ['a: x1 z3, b: w1 y-', 'a: x1 z3 n2, b: w1 y-'], 'the old one was given away');
  assert.deepEqual(after((at) => remove(at, ['a'])), ['b: w1', 'b: w1'], 'both are gone with their item');
  assert.deepEqual(after((at) => reject(at, ['n']), (at) => ({ type: 'bring', itemId: 'a', variants: [variant('m')] }), (at) => pick(at, ['m'])),
    ['a: x1 y4 z3 m2, b: w1', 'a: x1 y- z3 m2 n4, b: w1'], 'the number belongs to another one by now');
  // Pictures that came since stay.
  const came = addVariants(next, [{ itemId: 'a', variant: variant('late') }]);
  assert.equal(marks(back(came, change)), 'a: x1 y2 z3 late-, b: w1');
});

test('a picture given to another item stays there once somebody has judged it there', () => {
  const full = start();
  const given = carry(full, ['x', 'y'], 'b');
  const next = run(full, given);
  assert.equal(marks(next), 'a: z3, b: w1 x- y-');
  const settled = run(next, pick(next, ['x']));
  assert.equal(marks(back(settled, given)), 'a: y2 z3, b: w- x1', 'only the other one comes back');
  assert.equal(marks(run(back(settled, given), given)), 'a: z3, b: w- x1 y-');
  assert.equal(marks(back(run(next, reject(next, ['x', 'y'])), given)), 'a: z3, b: w1 x× y×', 'nothing is left to take back');
  assert.deepEqual(back(next, given), full);
});

test('a number that changed because a picture went changes back only when that picture comes back', () => {
  // The game needs two. When x goes, z takes its number: the file in the game is replaced either way.
  const full = board([item('a', { wanted: 2, variants: [picked('x', 1), picked('y', 2), picked('z', 3)] }), item('b')]);
  for (const [change, gone] of [[carry(full, ['x'], 'b'), 'a: y2 z1, b: x-'], [pick(full, ['x']), 'a: x- y2 z1, b: ']] as const) {
    const next = run(full, change);
    assert.equal(marks(next), gone);
    assert.deepEqual([back(next, change), run(back(next, change), change)], [full, next]);
    const judged = run(next, reject(next, ['x']));
    assert.equal(back(judged, change), judged, 'x stays as somebody left it, and so do the names of the files');
    const freed = run(next, pick(next, ['z']));
    assert.equal(marks(back(freed, change)), 'a: x1 y2 z-, b: ', 'z was freed since and is not settled on again');
  }
});
