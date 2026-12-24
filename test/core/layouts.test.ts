/** Where pictures lie when two people move them, add to them and share their work. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { apply, remove, shift } from '../../src/core/board.ts';
import { readLayout, writeJson } from '../../src/core/files.ts';
import { joinLayout, mergeBoard } from '../../src/core/merge.ts';
import { tilesOf, withPlaces } from '../../src/core/places.ts';
import { makeRequest } from '../../src/core/request.ts';
import type { BoardFull, Id, Layout, Spot } from '../../src/shared/types.ts';
import { board, chance, item, LATER, NOW, picked, variant } from './sample.ts';

type Places = Layout['places'];
const read = <T>(value: T): T => structuredClone(value);
const layout = (places: Places): Layout => ({ format: 1, id: 'b1', places });
/** One item with a picture for each of these places, and for each of `more`. */
const lying = (places: Places, ...more: Id[]) =>
  board([item('a', { variants: [...new Set([...Object.keys(places), ...more])].sort().map((id) => variant(id)) })], {}, [], places);

test('what I moved lies where I put it, and what they moved where they put it', () => {
  const base = lying({ a: [0, 0], b: [200, 0], c: [400, 0], d: [600, 0] });
  const [mine, theirs] = [apply(base, shift(base, { a: [1, 1], c: [2, 2] })!), apply(base, shift(base, { b: [3, 3], c: [4, 4] })!)];
  assert.deepEqual(mergeBoard(base, mine, read(theirs)).layout.places, { a: [1, 1], b: [3, 3], c: [2, 2], d: [600, 0] }, 'mine where both moved it');
  assert.deepEqual(mergeBoard(base, theirs, read(mine)).layout.places, { a: [1, 1], b: [3, 3], c: [4, 4], d: [600, 0] });
  const there = read(theirs);
  assert.equal(mergeBoard(base, base, there), there, 'nothing of mine: their very object, nothing to save');
  const same = read(mine);
  assert.equal(mergeBoard(base, mine, same).layout, same.layout);
  const next = mergeBoard(base, mine, there);
  assert.ok(next.items === there.items && next.board === there.board, 'only the layout has to be saved');
});

test('a place that is new on both sides is theirs, one that only I know stays', () => {
  const base = lying({ a: [0, 0] }, 'b', 'c');
  const mine = { ...base, layout: layout({ a: [0, 0], b: [10, 10], gone: [5, 5] }) };
  const theirs = { ...base, layout: layout({ a: [0, 0], b: [20, 20], c: [30, 30], left: [6, 6] }) };
  assert.deepEqual(mergeBoard(base, mine, read(theirs)).layout.places, { a: [0, 0], b: [20, 20], c: [30, 30], left: [6, 6], gone: [5, 5] });
});

test('pictures stay where they are when the file with their places is gone or cannot be read', () => {
  const base = lying({ a: [500, 700], b: [900, 100] });
  const away = apply(base, remove(base, ['a'])!);
  const lost = (full: BoardFull): BoardFull => ({ ...read(full), layout: layout({}) });
  assert.deepEqual(mergeBoard(base, base, lost(base)).layout.places, base.layout.places);
  const moved = apply(base, shift(base, { b: [1, 1] })!);
  assert.deepEqual(mergeBoard(base, moved, lost(base)).layout.places, { a: [500, 700], b: [1, 1] });
  const bare = lost(away);
  assert.equal(mergeBoard(base, base, bare), bare, 'another branch without these pictures gets no places of theirs');
});

/** Where each picture on the canvas lies, and which of them lie under another one. */
const spots = (full: BoardFull) => tilesOf(full).filter(({ variant: picture }) => picture?.state !== 'rejected').map(({ x, y }) => `${x} ${y}`);
const covered = (full: BoardFull) => { const all = spots(full); return all.length - new Set(all).size; };

test('two people ask for pictures before they share their work: none comes to lie under another', () => {
  const base = withPlaces(board([item('a', { variants: [variant('v1')] }), item('b'), item('c'), item('d')], { variants: 2 }));
  const ask = (id: Id, now: string) => withPlaces({ ...base, requests: [makeRequest(base, { kind: 'items', items: [id] }, null, now)] });
  const [an, binh] = [ask('b', NOW), ask('c', LATER)];
  assert.deepEqual(spots(an), spots(binh), 'both found the same free room');
  // Git joins the files by itself, for they are different lines.
  const shared: BoardFull = { ...base, requests: [...an.requests, ...binh.requests], layout: layout({ ...an.layout.places, ...binh.layout.places }) };
  assert.equal(covered(shared), 2);
  const machines = [[shared, shared], [an, an], [binh, binh], [base, an]].map(([was, mine]) => withPlaces(mergeBoard(was!, mine!, read(shared))));
  for (const full of machines) {
    assert.deepEqual([covered(full), spots(full).length], [0, 5]);
    assert.deepEqual(full.layout.places, machines[0]!.layout.places, 'the same on every machine, however it learns of it');
    assert.deepEqual(tilesOf(full).filter(({ item: { id } }) => id !== 'c').map(({ x, y }) => `${x} ${y}`), spots(an), 'only the later ones move');
  }
  const again = read(machines[0]!);
  assert.equal(mergeBoard(again, again, again), again, 'and then it is settled');
});

test('a picture that was turned down gives its place to another and is not moved for it', () => {
  const full = board([item('a', { variants: [variant('v1', { state: 'rejected' }), variant('v2'), picked('v3')] })], {}, [], { v1: [0, 0], v2: [0, 0], v3: [9, 9] });
  assert.equal(mergeBoard(full, full, full), full);
});

/** What Git makes of two versions of a file. Where both changed the same lines it takes those of one side; `clean`: nowhere. */
function byGit(t: TestContext, mine: Layout, base: Layout, theirs: Layout): { clean: boolean; sides: [Layout, Layout] } {
  const folder = mkdtempSync(join(tmpdir(), 'layout-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  for (const [name, value] of Object.entries({ mine, base, theirs })) writeFileSync(join(folder, name), writeJson(value));
  const git = (...how: string[]) => execFileSync('git', ['merge-file', '-p', ...how, 'mine', 'base', 'theirs'], { cwd: folder, encoding: 'utf8', stdio: 'pipe' });
  let clean = true;
  try { git(); } catch { clean = false; /* it ends with the number of conflicts */ }
  return { clean, sides: [readLayout(JSON.parse(git('--ours'))), readLayout(JSON.parse(git('--theirs')))] };
}

test('Git joins what two people did to different pictures by itself, neighbours too', (t) => {
  const base = layout({ a: [0, 0], c: [1, 0], d: [2, 0], g: [3, 0], k: [4, 0] });
  const change = (places: Places) => layout({ ...base.places, ...places });
  const { clean, sides } = byGit(t, change({ a: [9, 9], e: [5, 5] }), base, change({ c: [8, 8], h: [6, 6] }));
  assert.equal(clean, true);
  assert.deepEqual(sides[0], layout({ a: [9, 9], c: [8, 8], d: [2, 0], e: [5, 5], g: [3, 0], h: [6, 6], k: [4, 0] }));
  assert.deepEqual(sides[1], sides[0]);
});

test('and where it cannot, both sides are joined: every picture has a place, mine where both have one', (t) => {
  const base = layout({ a: [0, 0], c: [1, 0] });
  const { clean, sides: [mine, theirs] } = byGit(t, layout({ a: [9, 9], b1: [5, 5], c: [1, 0] }), base, layout({ a: [8, 8], b2: [6, 6], c: [1, 0], z: [7, 7] }));
  assert.equal(clean, false);
  assert.deepEqual(joinLayout(mine, theirs), layout({ a: [9, 9], b1: [5, 5], b2: [6, 6], c: [1, 0], z: [7, 7] }));
  assert.deepEqual(joinLayout(theirs, mine), layout({ a: [8, 8], b1: [5, 5], b2: [6, 6], c: [1, 0], z: [7, 7] }));
  assert.equal(writeJson(joinLayout(mine, layout(base.places))), writeJson(mine));
});

test('whatever two people move and add, Git loses no place', (t) => {
  const random = chance(41);
  let alone = 0;
  for (let round = 0; round < 12; round++) {
    const base = layout(Object.fromEntries(Array.from({ length: 30 }, (_, n): [Id, Spot] => [`v${n + 10}`, [n, 0]])));
    const work = (who: string, side: number): Layout => {
      const own = Array.from({ length: 1 + random(4) }, (): [Id, Spot] => [`v${10 + 2 * random(15) + side}`, [random(999), 1 + side]]);
      const fresh = Array.from({ length: random(3) }, (_, n): [Id, Spot] => [`v${10 + random(30)}${who}${n}`, [random(999), 9]]);
      return layout({ ...base.places, ...Object.fromEntries([...own, ...fresh]) });
    };
    const [an, binh] = [work('an', 0), work('binh', 1)];
    const { clean, sides } = byGit(t, an, base, binh);
    const next = joinLayout(...sides);
    assert.deepEqual(Object.keys(next.places).sort(), [...new Set([...Object.keys(an.places), ...Object.keys(binh.places)])].sort());
    if (!clean) continue;
    alone++;
    for (const [id, at] of Object.entries(next.places)) {
      const changed = [an, binh].map(({ places }) => places[id]).filter((one) => one && String(one) !== String(base.places[id]));
      assert.deepEqual(at, changed[0] ?? base.places[id]);
    }
  }
  assert.ok(alone > 5, `${alone} without a conflict`);
});
