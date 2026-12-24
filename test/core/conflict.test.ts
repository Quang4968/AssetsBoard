/** Two versions of one file and nobody knows how it began, as Git leaves them in a conflict. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinBoard, joinItem, joinRequest, joinStyle } from '../../src/core/merge.ts';
import type { Id, Item, ShotState, Variant } from '../../src/shared/types.ts';
import { LATER, NOW, board, item, picked, request, shot, style, variant } from './sample.ts';

const marksOf = ({ variants }: Item) => variants.map((one) => `${one.id} ${one.state} ${one.slot ?? '-'}`);

/** Whichever machine joins them; the first is what comes out on this one. */
const both = <T, R>(join: (a: T, b: T) => T, see: (one: T) => R, a: T, b: T): R => {
  const [here, there] = [see(join(a, b)), see(join(b, a))];
  assert.deepEqual(there, here, 'the same on the other machine');
  return here;
};

test('two versions of an item, and nobody knows how it began: nothing is lost that both cannot have', () => {
  const come = (hour: number) => ({ createdAt: `2026-12-23T${hour}:00:00.000Z` });
  const [mine, theirs] = [[variant('a1'), picked('a2', 1), variant('x1', come(14)), picked('x2', 2, come(15))],
    [variant('a1', { state: 'rejected' }), variant('a2'), picked('y1', 1, come(12))]];
  const an = item('a', { name: 'Gấu', note: 'nâu', rank: 'n1', wanted: 2, variants: mine });
  const binh = item('a', { name: 'Gấu', note: 'to', rank: 'n5', variants: theirs });
  assert.deepEqual(both(joinItem, marksOf, an, binh), ['a1 rejected -', 'a2 picked 1', 'y1 picked 3', 'x1 new -', 'x2 picked 2'],
    'pictures of both as they came, all that either settled on, and each has a number of its own');
  const single = [joinItem(an, binh), joinItem(binh, an)].map(({ note, rank, wanted }) => [note, rank, wanted]);
  assert.deepEqual(single, [['nâu', 'n1', 2], ['to', 'n5', 1]], 'of a single value mine wins');
  assert.deepEqual([joinItem(an, structuredClone(an)), both(joinItem, marksOf, an, item('a'))], [an, marksOf(an)]);
});

test('one picture that both judged, and numbers that both gave', () => {
  const join = (a: Variant[], b: Variant[]) => both(joinItem, marksOf, item('a', { variants: a }), item('a', { variants: b }));
  const refused = (id: Id) => variant(id, { state: 'rejected' });
  assert.deepEqual([join([picked('a1')], [refused('a1')]), join([refused('a1')], [variant('a1')])], [['a1 picked 1'], ['a1 rejected -']]);
  assert.deepEqual(join([picked('a1', 1), picked('a2', 2)], [picked('a2', 1), variant('a1')]), ['a1 picked 1', 'a2 picked 2']);
  assert.deepEqual(join([variant('a1'), picked('a2', 3)], [variant('a1'), picked('a2', 2)]), ['a1 new -', 'a2 picked 2'], 'the lower one');
  const [old, late] = [variant('z', { createdAt: NOW }), variant('b', { createdAt: LATER })];
  assert.deepEqual(join([old, late], [late, old]), ['z new -', 'b new -'], 'in another order on each side: as they came');
  assert.deepEqual(join([late, old, variant('c')], [late, old]), ['b new -', 'z new -', 'c new -'], 'in one order on both sides: as it is');
  // Two machines drew the same shot.
  const [one, two] = [variant('a1', { createdAt: LATER, width: 1 }), variant('a1', { width: 2 })];
  assert.deepEqual(both(joinItem, ({ variants }) => variants.map(({ width }) => width), item('a', { variants: [one] }), item('a', { variants: [two] })), [2]);
});

test('two versions of a request: a picture that came is there, and what one gave up is given up', () => {
  const states: ShotState[] = ['waiting', 'failed', 'cancelled', 'done'];
  const made = (list: ShotState[], who: string) => request('R001kqvm', list.map((state, i) =>
    shot(`R001kqvm-s${String(i + 95).padStart(2, '0')}`, ['a'], state, { reason: state === 'failed' ? who : null, prompt: who })));
  const pairs = states.flatMap((a) => states.map((b) => [a, b] as const));
  const [an, binh] = [made(pairs.map(([a]) => a), 'An'), made(pairs.map(([, b]) => b), 'Bình')];
  const next = both(joinRequest, ({ shots }) => shots.map(({ file, state }) => `${file} ${state}`), an, binh);
  assert.deepEqual(next, pairs.map(([a, b], i) => `${an.shots[i]!.file} ${states[Math.max(states.indexOf(a), states.indexOf(b))]}`));
  assert.deepEqual(joinRequest(an, binh).shots[5]!.reason, 'An');
  const part = (from: number, to: number) => ({ ...an, shots: an.shots.slice(from, to) });
  assert.deepEqual(both(joinRequest, (one) => one, part(0, 9), part(3, 16)), an, 'a shot that only one side has, behind s99 too');
});

test('two versions of a board and of a style', () => {
  const [mine, theirs] = [board([], { name: 'Bếp', variants: 5 }).board, board([], { styleId: 's1' }).board];
  assert.deepEqual(joinBoard(mine, theirs), mine);
  const refs = (a: string, b: string) => {
    const files = (all: string) => style({ refs: [...all].map((name) => `${name}.png`) });
    return both(joinStyle, (one) => one.refs.map((file) => file[0]).join(''), files(a), files(b));
  };
  assert.deepEqual([refs('z', 'za'), refs('zb', 'za'), refs('', 'a'), refs('zab', 'zba')], ['za', 'zab', 'a', 'abz']);
  assert.equal(refs('zxb', 'zxa'), 'zxa', 'at most three, and first what both have');
  assert.deepEqual(joinStyle(style({ rules: 'Flat.' }), style({ name: 'x' })), style({ rules: 'Flat.' }));
});
