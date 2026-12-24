import assert from 'node:assert/strict';
import { test } from 'node:test';
import { between, byRank, isRank, LAST_RANK, ranksAfter, ranksBetween } from '../../src/core/rank.ts';
import { chance } from './sample.ts';

const rises = (ranks: string[]) => { for (let i = 1; i < ranks.length; i++) assert.ok(ranks[i - 1]! < ranks[i]!, `${ranks[i - 1]} before ${ranks[i]}`); };
const longest = (ranks: string[]) => Math.max(...ranks.map((rank) => rank.length));

test('numbers of every length sort as texts, up and down', () => {
  const up = [between(null, null)];
  const down = [...up];
  for (let n = 0; n < 2000; n++) { up.push(between(up.at(-1)!, null)); down.unshift(between(null, down[0]!)); }
  const all = [...down.slice(0, -1), ...up];
  rises(all);
  assert.ok(all.every(isRank));
  for (const rank of ['l00', 'm0', 'mz', 'n0', 'nz', 'o10', 'ozz', 'p100']) assert.ok(all.includes(rank), rank);
  assert.equal(longest(all), 4);
});

test('there is always room between two, and the ranks stay short', () => {
  const gaps = [['n5', 'n9'], ['n5', 'n6'], ['n5i', 'n6'], ['n5', 'n5i'], ['n5', 'n51'], ['n54', 'n55i'], ['n5zz', 'n6'], [null, 'n0'], ['n5i', null]] as const;
  assert.deepEqual(gaps.map(([a, b]) => between(a, b)), ['n7', 'n5i', 'n5r', 'n59', 'n50i', 'n55', 'n5zzi', 'mz', 'n6']);
  const random = chance(5);
  const list: string[] = [];
  for (let n = 0; n < 4000; n++) {
    // Rows go, too, and leave gaps of every kind.
    if (list.length > 300) list.splice(random(list.length), 1);
    const at = random(list.length + 1);
    list.splice(at, 0, between(list[at - 1] ?? null, list[at] ?? null));
    if (n % 100 === 0) rises(list);
  }
  rises(list);
  assert.ok(list.every(isRank) && longest(list) < 9, `longest ${longest(list)}`);
  for (const side of [0, 1, 2]) {
    let [a, b] = ['n0', 'n1'];
    for (let n = 0; n < 300; n++) {
      const middle = between(a, b);
      assert.ok(a < middle && middle < b && isRank(middle));
      if (side === 1 || (side === 2 && n % 2)) a = middle; else b = middle;
    }
    assert.ok(Math.max(a.length, b.length) < 70, 'three hundred times into the same gap');
  }
});

test('rows added at the end keep ranks of a few characters', () => {
  assert.deepEqual(ranksAfter(null, 0), []);
  let last: string | null = null;
  const all: string[] = [];
  for (const count of [1, 500, 36, 37, ...Array<number>(4000).fill(1)]) { all.push(...ranksAfter(last, count)); last = all.at(-1)!; }
  assert.equal(all.length, 4574);
  rises(all);
  assert.ok(all.every(isRank) && longest(all) <= 8, `longest ${longest(all)}`);
});

test('two people add a list at the same time: one list comes behind the other', () => {
  const list = (who: string) => ranksAfter('n7', 40).map((rank) => ({ rank, id: who }));
  const one = list('1');
  let two = list('2');
  while (two[0]!.rank === one[0]!.rank) two = list('2'); // One time in about a thousand chance gives both the same beginning.
  assert.match([...one, ...two].sort(byRank).map(({ id }) => id).join(''), /^(1+2+|2+1+)$/);
  assert.ok(new Set(Array.from({ length: 300 }, () => list('x')[0]!.rank)).size > 180, 'there are many beginnings');
});

test('ranks spread between two are even', () => {
  assert.deepEqual(ranksBetween('n0', 'n1', 3), ['n09', 'n0i', 'n0r']);
  const many = ranksBetween('n0', 'n1', 500);
  rises(['n0', ...many, 'n1']);
  assert.ok(longest(many) <= 4);
  rises([LAST_RANK, ...ranksBetween(LAST_RANK, null, 20)]);
  assert.deepEqual(ranksBetween(null, null, 0), []);
});

test('only what sorts and leaves room is a rank', () => {
  for (const rank of ['n0', 'mz', 'n1i', 'o10', 'l00', 'n001', LAST_RANK]) assert.ok(isRank(rank), rank);
  const wrong = ['', 'n', 'o05', 'n00', 'n1i0', 'N0', 'zz', 'b', '100', 'n-1', 'n 1', 'n1I', 'né', 'z'.repeat(14), `x${'z'.repeat(11)}`];
  for (const value of [...wrong, 5, null, undefined, {}]) assert.equal(isRank(value), false, String(value));
  assert.ok(LAST_RANK > ranksAfter('pzzz', 1)[0]!, 'behind every row of a board');
  assert.throws(() => between('b', null), /"b" is no rank/);
  for (const [a, b] of [['n1', 'n1'], ['n2', 'n1']]) assert.throws(() => between(a!, b!), /no rank between/);
});

test('rows with the same rank have the same order on every machine', () => {
  const rows = [{ rank: 'n1', id: 'b' }, { rank: 'n0', id: 'c' }, { rank: 'n1', id: 'a' }];
  for (const list of [rows, rows.toReversed()]) assert.deepEqual(list.toSorted(byRank).map(({ id }) => id), ['c', 'a', 'b']);
  const [b, , a] = rows;
  assert.ok(byRank(a!, b!) < 0 && byRank(b!, a!) > 0 && byRank(b!, { ...b! }) === 0);
});
