/** Whatever a person does, and whatever arrives in between: undo and redo lead back to the very same board. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { add, addVariants, apply, bring, bringVersion, carry, edit, invert, isShown, move, pick, reject, remove, shift, type Change } from '../../src/core/board.ts';
import { meets } from '../../src/core/box.ts';
import { readItem, readLayout } from '../../src/core/files.ts';
import { tilesOf, withPlaces, withRoomFor } from '../../src/core/places.ts';
import { byRank } from '../../src/core/rank.ts';
import type { BoardFull, Id, Layout, Spot, Variant } from '../../src/shared/types.ts';
import { board, chance, item, picked, variant } from './sample.ts';

const run = (full: BoardFull, change: Change | null) => apply(full, change!);
const back = (full: BoardFull, change: Change | null) => apply(full, invert(change!));
const three = (id: Id) => ['x', 'y', 'z'].map((name) => variant(`${id}${name}`));
/** A place for each of these. */
const spread = (ids: Id[]): Layout['places'] => Object.fromEntries(ids.map((id, n): [Id, Spot] => [id, [n * 200, n * 7]]));

test('pictures are put elsewhere on the canvas, in whole px, and nothing else changes', () => {
  const full = board([item('a', { variants: three('a') })], {}, [], spread(['ax', 'ay', 'gone']));
  const change = shift(full, { ax: [10.4, -3.6], ay: [200, 7], az: [5, 5], other: [1, 1] });
  assert.deepEqual(change, { type: 'shift', places: [{ id: 'ax', before: [0, 0], after: [10, -4] }] }, 'only what lies elsewhere then, and what has a place');
  const next = run(full, change);
  assert.deepEqual(next.layout.places, { ...full.layout.places, ax: [10, -4] });
  assert.ok(next.items === full.items && next.board === full.board && next.requests === full.requests, 'no other file is written');
  assert.deepEqual(back(next, change), full);
  assert.equal(run(next, change), next, 'a second time changes nothing');
  assert.equal(back(full, change), full);
  assert.deepEqual([shift(full, {}), shift(full, { ax: [0.2, -0.3] }), shift(full, { az: [1, 1] })], [null, null, null]);

  const both = shift(full, { ax: [1, 2], ay: [3, 4] });
  const later = run(run(full, both), shift(run(full, both), { ay: [9, 9] }));
  assert.deepEqual(back(later, both).layout.places, { ...full.layout.places, ay: [9, 9] }, 'where they were before that step, but for one that somebody has moved since');
});

/** What a person can do next, by chance. `n`: makes the ids of new pictures. Null when it would change nothing. */
function step(full: BoardFull, random: (below: number) => number, n: number): [kind: string, Change | null] {
  const { id = 'gone', variants = [] } = full.items[random(full.items.length || 1)] ?? {};
  const all = full.items.flatMap((one) => one.variants.map((picture) => picture.id));
  /** One picture of the item, some of all, or some of the item with one that is gone. */
  const some = [
    () => [variants[random(variants.length || 1)]?.id ?? 'gone'], () => all.filter(() => random(4) === 0), () => [...variants.map((one) => one.id), 'gone'],
  ][random(3)]!();
  const row = { code: '', name: `n${n}`, note: '', wanted: 1 + random(2), size: null, start: 1 };
  const kinds: Record<string, () => Change | null> = {
    settle: () => pick(full, some), free: () => pick(full, some), refuse: () => reject(full, some), move: () => move(full, id, random(7)),
    edit: () => edit(full, id, { wanted: random(4) }), remove: () => (random(3) ? null : remove(full, [id, full.items[0]?.id ?? ''])), add: () => add(full, [row, row]),
    carry: () => carry(full, some, full.items[random(full.items.length || 1)]?.id ?? ''), bring: () => bring(full, id, [variant(`o${n}`), variant(`p${n}`)]),
    shift: () => shift(full, Object.fromEntries(some.map((one): [Id, Spot] => [one, [random(900), random(900)]]))),
    version: () => bringVersion(full, some[0] ?? 'gone', variant(`q${n}`, { parent: some[0] ?? null }), random(3) > 0),
  };
  const kind = Object.keys(kinds)[random(11)]!;
  return [kind, kinds[kind]!()];
}

/** Five rows with three pictures each; some rows have the same rank: two people added them at the same time. */
const start = () => board(['a', 'b', 'c', 'd', 'e'].map((id, i) => item(id, { rank: `n${i >> 1}`, wanted: 1 + (i % 3), variants: three(id) })), {}, [],
  spread(['a', 'b', 'c', 'd', 'e'].flatMap((id) => [`${id}x`, `${id}y`, `${id}z`]).concat(Array.from({ length: 40 }, (_, n) => `o${n}`))));

test('any row of steps can be undone to the start, and the board stays sound on the way', () => {
  const random = chance(7);
  const pictures = (full: BoardFull) => full.items.flatMap(({ variants }) => variants.map(({ id }) => id)).sort();
  const seen = new Set<string>();
  for (let round = 0; round < 120; round++) {
    let full = start();
    const states = [full];
    const steps: Change[] = [];
    for (let n = 0; n < 40; n++) {
      const [kind, change] = step(full, random, n);
      if (!change) continue;
      const before = pictures(full);
      const next = run(full, change);
      assert.notDeepEqual(next, full, `${kind}: a step that changes nothing is none`);
      full = next;
      seen.add(kind);
      steps.push(change); states.push(full);
      const after = [...before, ...(kind === 'bring' ? [`o${n}`, `p${n}`] : kind === 'version' ? [`q${n}`] : [])].sort();
      if (kind !== 'remove') assert.deepEqual(pictures(full), after, `${kind} loses and doubles no picture`);
      assert.deepEqual(full.items, full.items.toSorted(byRank), 'the rows are in order');
      for (const one of full.items) assert.deepEqual(readItem(one), one, 'settled pictures have numbers of their own');
      assert.deepEqual(readLayout(full.layout), full.layout);
    }
    const end = full;
    for (let n = steps.length - 1; n >= 0; n--) { full = back(full, steps[n]!); assert.deepEqual(full, states[n]); }
    for (const [n, one] of steps.entries()) { full = run(full, one); assert.deepEqual(full, states[n + 1]); }
    assert.deepEqual(full, end);
  }
  assert.equal(seen.size, 11, 'every kind of step was there');
});

test('pictures that arrived after a step stay when it is undone and redone, and everything else is as it was', () => {
  const random = chance(8);
  const seen = new Set<string>();
  for (let round = 0; round < 400; round++) {
    let full = start();
    for (let n = 0; n < 8; n++) full = apply(full, step(full, random, n)[1] ?? { type: 'add', items: [] });
    const [kind, change] = step(full, random, 9);
    if (!change) continue;
    const next = run(full, change);
    // Pictures that are drawn come at the end of their item and have a place already.
    const rows = full.items.filter(({ id }) => next.items.some((one) => one.id === id));
    const come = (at: BoardFull): BoardFull => {
      const came = addVariants(at, rows.flatMap(({ id }, i) => (i % 2 ? [] : [{ itemId: id, variant: variant(`late${id}`) }])));
      return { ...came, layout: { ...came.layout, places: { ...came.layout.places, ...spread(rows.map(({ id }) => `late${id}`)) } } };
    };
    const sorted = (list: Variant[]) => list.toSorted((a, b) => (a.id < b.id ? -1 : 1));
    const order = ({ items, ...others }: BoardFull) => ({ ...others, items: items.map((one) => ({ ...one, variants: sorted(one.variants) })) });
    const undone = back(come(next), change);
    assert.deepEqual(undone, come(full), kind);
    // Own pictures that are brought back stand behind those that came meanwhile.
    if (kind === 'bring' || kind === 'version') assert.deepEqual(order(run(undone, change)), order(come(next))); else assert.deepEqual(run(undone, change), come(next), kind);
    seen.add(kind);
  }
  assert.equal(seen.size, 11);
});

test('whatever comes back among whatever is there: nothing that is seen moves, and what comes back covers nothing that came meanwhile', () => {
  const random = chance(9);
  let [stayed, moved] = [0, 0];
  for (let round = 0; round < 400; round++) {
    const full = withPlaces(start());
    const some = full.items.flatMap(({ variants }) => variants.map(({ id }) => id)).filter(() => random(3) === 0);
    const change = random(2) ? reject(full, some) : remove(full, [full.items[random(5)]!.id]);
    if (!change) continue;
    const away = run(full, change);
    const seen = tilesOf(away).filter(({ variant: picture }) => isShown(picture, false));
    // Others are put anywhere meanwhile, also to where the ones that are away have been.
    const put = shift(away, Object.fromEntries(seen.filter(() => random(4) === 0).map(({ id }): [Id, Spot] => [id, [random(900), random(40)]])));
    const now = put ? run(away, put) : away;
    const next = withPlaces(withRoomFor(now, back(now, change), full));
    const there = new Map(seen.map(({ id }) => [id, now.layout.places[id]]));
    const came = tilesOf(next).filter(({ id, variant: picture }) => isShown(picture, false) && !there.has(id));
    for (const [id, at] of there) assert.deepEqual(next.layout.places[id], at);
    const news = tilesOf(next).filter(({ id, x, y }) => there.has(id) && String([x, y]) !== String(full.layout.places[id]));
    for (const one of came) {
      assert.deepEqual(news.filter((other) => meets(one, other)).map(({ id }) => id), [], `round ${round}: ${one.id}`);
      if (String([one.x, one.y]) === String(full.layout.places[one.id])) stayed++; else moved++;
    }
  }
  assert.ok(stayed > 200 && moved > 100, `${stayed} ${moved}`);
});

test('undo of a trade finds the old picture again, whatever came and wherever the others lie by now', () => {
  const full = board([item('a', { variants: [picked('v1'), variant('v2')] })], {}, [], { v1: [0, 0], v2: [200, 0] });
  const trade = pick(full, ['v2']);
  const traded = run(full, trade);
  const moved = run(traded, shift(traded, { v1: [500, 500] }));
  const came = addVariants(moved, [{ itemId: 'a', variant: variant('v3') }]);
  const undone = back(came, trade);
  assert.deepEqual(undone.items[0]!.variants, [picked('v1'), variant('v2'), variant('v3')]);
  assert.deepEqual(undone.layout, moved.layout, 'the canvas is another step');
});
