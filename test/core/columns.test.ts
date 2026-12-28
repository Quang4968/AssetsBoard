/** A whole board in order: which pictures stand beside which, how large a screen can show all of them, and what stays where it is when more are asked for. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Frame } from '../../src/core/arrange.ts';
import { inColumns, TILE } from '../../src/core/columns.ts';
import type { Id, Spot } from '../../src/shared/types.ts';
import { timeOf } from '../speed.ts';
import { chance } from './sample.ts';

const frame = (id: Id, group: number, version: number, from: Id | null = null, patch: Partial<Frame> = {}): Frame => ({ id, group, version, from, x: 0, y: 0, w: TILE, h: TILE, ...patch });
const put = (frames: Frame[], places: Map<Id, Spot>): Frame[] => frames.map((one) => { const [x, y] = places.get(one.id)!; return { ...one, x, y }; });
const say = (frames: Frame[], calm = false) => [...inColumns(frames, calm)].map(([id, at]) => `${id} ${at}`).join(' ');
/** Items with so many first pictures each, and new versions of the first one. */
const items = (count: number, firsts: number, versions: number): Frame[] => Array.from({ length: count }, (_, n) => [
  ...Array.from({ length: firsts }, (_, k) => frame(`i${n}f${k}`, n, k + 1)), ...Array.from({ length: versions }, (_, k) => frame(`i${n}v${k}`, n, firsts + k + 1, `i${n}f0`)),
]).flat();
/** How large a usual window shows all of them. */
const seenAt = (frames: Frame[]) => {
  const [w, h] = [Math.max(...frames.map(({ x }) => x + TILE)), Math.max(...frames.map(({ y }) => y + TILE))];
  return Math.min(1, 1516 / w, 794 / h);
};

test('new versions follow to the right of what they were drawn from, and those with versions of their own come last', () => {
  assert.equal(say([frame('a', 0, 1), frame('b', 0, 2, 'a'), frame('c', 0, 3, 'a')]), 'a 0,0 b 226,0 c 406,0');
  assert.equal(say([frame('a', 0, 1), frame('b', 0, 2, 'a'), frame('c', 0, 3, 'a'), frame('d', 0, 4, 'b'), frame('e', 0, 5, 'b')]), 'a 0,0 c 226,0 b 434,0 d 660,0 e 840,0', 'and stand apart from the others');
  assert.equal(say([frame('a', 0, 1), frame('b', 0, 2, 'a'), frame('c', 0, 3, 'a'), frame('d', 0, 4, 'b'), frame('e', 0, 5, 'c')]),
    'a 0,0 b 226,0 d 452,0 c 226,212 e 452,212', 'two of them have versions: each has a line');
  assert.equal(say([frame('a', 0, 1), frame('b', 0, 2), frame('c', 0, 3, 'a'), frame('d', 0, 4, 'b')]), 'a 0,0 c 226,0 b 0,212 d 226,212', 'and so has every first picture with versions');
  assert.equal(say([frame('a', 0, 1), frame('b', 1, 1, 'a')]), 'a 0,0 b 208,0', 'one that is drawn from another item stands with its own');
});

test('whatever its shape a picture has a place of one size: nothing moves when it comes', () => {
  const frames = items(9, 3, 2);
  const flat = frames.map((one, n) => ({ ...one, h: 40 + ((n * 37) % 120), w: 44 + ((n * 53) % 120) }));
  assert.deepEqual(inColumns(flat, false), inColumns(frames, false));
});

test('columns are as wide and as high as a screen can show the whole of them largest', () => {
  for (const [count, firsts, versions, least] of [[4, 2, 2, 0.95], [8, 3, 4, 0.55], [14, 3, 1, 0.6], [40, 1, 4, 0.3], [60, 4, 0, 0.34]] as const) {
    const frames = items(count, firsts, versions);
    const scale = seenAt(put(frames, inColumns(frames, false)));
    assert.ok(scale >= least, `${count} items: ${scale.toFixed(2)}, not ${least}`);
  }
});

test('the items follow in the order of the list: beside, below or in the next column', () => {
  const frames = items(20, 2, 1);
  const places = inColumns(frames, false);
  const heads = Array.from({ length: 20 }, (_, n) => places.get(`i${n}f0`)!);
  assert.deepEqual(heads[0], [0, 0]);
  for (const [n, [x, y]] of heads.entries()) { const [left, top] = heads[n - 1] ?? [-1, 0]; assert.ok(x > left || (x <= left && y > top), `${n}: ${x},${y} after ${left},${top}`); }
});

test('while everything is in order most of it stays where it is when more is asked for', () => {
  const random = chance(61);
  let [moved, all, anew] = [0, 0, 0];
  for (let round = 0; round < 60; round++) {
    let frames = items(6 + random(10), 1 + random(3), random(3));
    frames = put(frames, inColumns(frames, false));
    for (let n = 0; n < 6; n++) {
      const source = frames[random(frames.length)]!;
      const last = Math.max(...frames.filter(({ group }) => group === source.group).map(({ version }) => version));
      const fresh = Array.from({ length: 2 }, (_, k) => frame(`r${round}n${n}k${k}`, source.group, last + k + 1, source.id, { isNew: true }));
      const places = inColumns([...frames, ...fresh], true);
      const gone = frames.filter(({ id, x, y }) => String(places.get(id)) !== `${x},${y}`).length;
      [moved, all, anew] = [moved + gone, all + frames.length, anew + Number(gone > frames.length / 2)];
      frames = put([...frames, ...fresh], places).map((one) => ({ ...one, isNew: false }));
      const best = seenAt(put(frames, inColumns(frames, false)));
      assert.ok(seenAt(frames) >= 0.7 * best - 1e-9, `round ${round}: ${seenAt(frames)} of ${best}`);
    }
  }
  assert.ok(moved / all < 0.27 && anew < 72, `${moved} of ${all} moved, ${anew} of 360 times most of them`);
});

test('new items go where there is room, and nothing makes way for them', () => {
  const old = items(5, 2, 2);
  const frames = put(old, inColumns(old, false));
  const fresh = [frame('x0', 5, 1, null, { isNew: true }), frame('x1', 5, 2, null, { isNew: true })];
  const places = inColumns([...frames, ...fresh], true);
  assert.deepEqual(frames.filter(({ id, x, y }) => String(places.get(id)) !== `${x},${y}`), []);
  assert.equal(new Set([...places.values()].map(String)).size, places.size);
});

test('a board of 2000 pictures is put in order between two frames of the screen', () => {
  for (const frames of [items(200, 4, 6), items(1000, 2, 0), items(1, 1, 1999)]) {
    const lying = put(frames, inColumns(frames, false));
    for (const calm of [false, true]) { const ms = timeOf(() => inColumns(lying, calm)); assert.ok(ms < 60, `${ms} ms${calm ? ' calmly' : ''}`); }
  }
});
