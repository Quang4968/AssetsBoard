/** Putting pictures in order: whatever they are and wherever they lie, none covers another and none is forgotten. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arrange, flow, NAME, WIDE, type Arrangement, type Frame } from '../../src/core/arrange.ts';
import type { Id, Spot } from '../../src/shared/types.ts';
import { chance } from './sample.ts';

const KINDS: Arrangement[] = ['item', 'origin', 'tidy', 'grid', 'row', 'column'];
const frame = (id: Id, x: number, y: number, patch: Partial<Frame> = {}): Frame => ({ id, group: 0, version: 1, from: null, x, y, w: 100, h: 100, ...patch });
const moved = (frames: Frame[], places: Map<Id, Spot>): Frame[] => frames.map((one) => { const [x, y] = places.get(one.id)!; return { ...one, x, y }; });
/** Where each of them goes: "a 0,0 b 126,0". */
const say = (kind: Arrangement, frames: Frame[], whole = false) => [...arrange(kind, frames, whole)].map(([id, at]) => `${id} ${at}`).join(' ');
const corner = (frames: Frame[]) => [Math.min(...frames.map(({ x }) => x)), Math.min(...frames.map(({ y }) => y))];

/** Two frames that cover each other, or one that covers the name above the other. */
function clash(frames: Frame[]): string | null {
  const inOrder = frames.toSorted((a, b) => a.x - b.x);
  for (const [i, a] of inOrder.entries()) for (const b of inOrder.slice(i + 1)) {
    if (b.x >= a.x + a.w) break;
    if (a.y - NAME < b.y + b.h && b.y - NAME < a.y + a.h) return `${a.id} and ${b.id}`;
  }
  return null;
}

/**
 * Up to 60 frames of every shape, lying anywhere, also on each other. They come from each other in long rows, in circles, and from
 * pictures that are not among them.
 */
function some(random: (below: number) => number): Frame[] {
  const count = 1 + random(60);
  const versions = new Map<number, number>();
  return Array.from({ length: count }, (_, n) => {
    const group = random(12);
    versions.set(group, (versions.get(group) ?? 0) + 1);
    const from = [null, null, `f${random(count)}`, `f${Math.max(0, n - 1)}`, 'gone'][random(5)]!;
    const [w, h] = [44 + random(125), 44 + random(125)];
    return { id: `f${n}`, group, version: versions.get(group)!, from, x: random(3000) - 800, y: random(2000) - 500, w, h };
  }).sort(() => random(3) - 1);
}

test('every way gives every frame a place of its own, and frames that are in order stay', () => {
  const random = chance(21);
  for (let round = 0; round < 500; round++) {
    const frames = some(random);
    for (const kind of KINDS) for (const whole of [true, false]) {
      const about = `${kind}${whole ? ' of all' : ''}, round ${round}`;
      const places = arrange(kind, frames, whole);
      assert.deepEqual([...places.keys()].sort(), frames.map(({ id }) => id).sort(), about);
      const next = moved(frames, places);
      assert.equal(clash(next), null, about);
      assert.deepEqual(corner(next), whole && kind !== 'tidy' ? [0, 0] : corner(frames), `${about}: the corner`);
      assert.ok([...places.values()].flat().every(Number.isInteger), about);
      assert.deepEqual(arrange(kind, next, whole), places, `${about}: a second time nothing moves`);
      assert.deepEqual(arrange(kind, frames.toReversed(), whole).size, places.size);
    }
  }
});

test('nothing to put in order, and a single frame', () => {
  for (const kind of KINDS) {
    assert.equal(arrange(kind, [], true).size, 0);
    assert.equal(say(kind, [frame('a', 7, -9)]), 'a 7,-9');
  }
});

test('by item: a line of versions for each, with room where an arrow runs', () => {
  const [a, b, c] = [frame('a', 500, 40), frame('a2', 0, 0, { version: 2, from: 'a', h: 160 }), frame('a3', 9, 9, { version: 3 })];
  const other = frame('b', 3, 3, { group: 1, w: 50 });
  assert.equal(say('item', [other, c, b, a], true), 'a 0,0 a2 158,0 a3 270,0 b 414,0');
  assert.equal(say('item', [other, c, b, a]), 'a 0,0 a2 158,0 a3 270,0 b 414,0', 'some of them from where they begin');
  const many = Array.from({ length: 12 }, (_, n) => frame(`i${n}`, 0, 0, { group: n, h: n === 3 ? 160 : 100 }));
  const places = arrange('item', many, true);
  assert.deepEqual([places.get('i9'), places.get('i10')], [[1296, 0], [0, 226]], `lines of ${WIDE}, the next one below the tallest`);
  assert.deepEqual(arrange('item', many, false).get('i11'), [11 * 144, 0], 'some of them stay on one line');
  const long = arrange('item', Array.from({ length: 20 }, (_, n) => frame(`v${n}`, 0, 0, { version: n + 1 })), true);
  assert.deepEqual([long.get('v11'), long.get('v12')], [[1232, 0], [0, 166]], 'one item with more than a line');
});

test('a large board is about as much wider than high as a screen', () => {
  const frames = Array.from({ length: 1500 }, (_, n) =>
    frame(`f${n}`, 0, 0, { group: n >> 2, version: (n & 3) + 1, w: 168, h: 120 + (n % 40), from: n & 3 ? `f${n - 1}` : null }));
  for (const kind of ['item', 'origin', 'grid'] as const) {
    const next = moved(frames, arrange(kind, frames, true));
    const [w, h] = [Math.max(...next.map((one) => one.x + one.w)), Math.max(...next.map((one) => one.y + one.h))];
    assert.ok(w / h > 1 && w / h < 3, `${kind}: ${w} x ${h}`);
  }
});

test('by origin: what was drawn from a picture stands to its right, from top to bottom', () => {
  const tree = [
    frame('a', 0, 0), frame('a2', 0, 0, { version: 2, from: 'a' }), frame('a3', 0, 0, { version: 3, from: 'a' }), frame('a4', 0, 0, { version: 4, from: 'a2', h: 200 }),
    frame('b', 0, 0, { group: 1, from: 'gone' }),
  ];
  assert.equal(say('origin', tree, true), 'a 0,0 a2 184,0 a4 368,0 a3 184,244 b 0,410');
  const circle = [frame('x', 5, 5, { from: 'y' }), frame('y', 9, 9, { version: 2, from: 'x' }), frame('z', 9, 9, { version: 3, from: 'z' })];
  assert.equal(say('origin', circle), 'z 5,5 x 5,171 y 189,171', 'one that comes from itself, and two that come from each other');
  const random = chance(22);
  for (let round = 0; round < 100; round++) {
    const frames = some(random).map((one, n, all) => ({ ...one, from: n && random(2) ? all[random(n)]!.id : null }));
    const next = new Map(moved(frames, arrange('origin', frames, true)).map((one) => [one.id, one]));
    for (const { x, y, from } of next.values()) { const source = next.get(from ?? ''); if (source) assert.ok(x === source.x + source.w + 84 && y >= source.y); }
  }
});

test('tidy straightens lines where they lie', () => {
  const frames = [frame('a', 1000, 520), frame('b', 1210, 480), frame('c', 1190, 700), frame('d', 1020, 730, { from: 'x' }), frame('e', 1400, 490, { from: 'b' })];
  const lines = 'a 1000,480 b 1126,480 e 1284,480 d 1000,646 c 1126,646';
  assert.deepEqual([say('tidy', frames), say('tidy', frames, true)], [lines, lines], 'all there is stays there, too');
  // A flat picture beside a tall one, whose middle is below it once both stand on one line.
  const [flat, tall] = [frame('flat', 0, 60, { h: 44 }), frame('tall', 200, 0, { group: 1, h: 168 })];
  const once = moved([flat, tall], arrange('tidy', [flat, tall], false));
  assert.deepEqual(once.map(({ x, y }) => [x, y]), [[0, 0], [126, 0]]);
  assert.equal(say('tidy', once), 'flat 0,0 tall 126,0', 'they stay on one line');
});

test('a grid, a row and a column', () => {
  const sizes = [[168, 100], [44, 168], [100, 60], [90, 90], [168, 168]];
  const frames = sizes.map(([w, h], n) => frame('abcde'[n]!, 50, 60, { group: n, w, h }));
  assert.equal(say('grid', frames), 'a 50,60 b 244,60 c 438,60 d 50,294 e 244,294');
  assert.equal(say('row', frames), 'a 50,60 b 244,60 c 314,60 d 440,60 e 556,60');
  assert.equal(say('column', frames), 'a 50,60 b 50,226 c 50,460 d 50,586 e 50,742');
  const eight = Array.from({ length: 8 }, (_, n) => frame(`g${n}`, 0, 0, { version: n + 1 }));
  assert.deepEqual(arrange('grid', eight, true).get('g7'), [0, 166], 'seven side by side at least when it is the whole board');
});

test('groups one after the other keep together', () => {
  const size = (id: Id, w = 100) => ({ id, w, h: 100, from: null });
  const spots = flow([[size('a'), size('b')], [size('c')], [size('d'), size('e')]], [10, 20], 420);
  assert.deepEqual([...spots.values()], [[10, 20], [122, 20], [266, 20], [10, 186], [122, 186]], 'd and e go to the next line together');
  assert.equal(flow([], [0, 0], WIDE).size, 0);
});
