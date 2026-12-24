/** Boxes on the canvas. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { around, covered, grown, holds, meets, type Box } from '../../src/core/box.ts';
import { chance } from './sample.ts';

const box = (x: number, y: number, w: number, h: number): Box => ({ x, y, w, h });
const one = box(100, 100, 40, 20);

test('two boxes meet when they have a part in common, not when only their edges touch', () => {
  for (const other of [one, box(139, 119, 5, 5), box(90, 90, 11, 11), box(110, 105, 2, 2), box(0, 105, 500, 1)]) {
    assert.deepEqual([meets(one, other), meets(other, one)], [true, true], JSON.stringify(other));
  }
  for (const other of [box(140, 100, 40, 20), box(100, 120, 40, 20), box(60, 100, 40, 20), box(100, 80, 40, 20), box(500, 105, 5, 5), box(110, 500, 5, 5)]) {
    assert.deepEqual([meets(one, other), meets(other, one)], [false, false], JSON.stringify(other));
  }
});

test('one box holds another only when all of it is inside', () => {
  assert.deepEqual([holds(one, one), holds(one, box(100, 100, 1, 1)), holds(one, box(139, 119, 1, 1))], [true, true, true]);
  const others = [box(99, 100, 5, 5), box(100, 99, 5, 5), box(136, 100, 5, 5), box(100, 116, 5, 5), box(0, 0, 500, 500)];
  for (const other of others) assert.equal(holds(one, other), false, JSON.stringify(other));
});

test('a box that grows stays around its middle', () => {
  assert.deepEqual(grown(one, 10), box(90, 90, 60, 40));
  assert.deepEqual(grown(grown(one, 7), -7), one);
  assert.ok(holds(grown(one, 1), one) && !holds(one, grown(one, 1)));
});

test('how much of the smaller one is covered', () => {
  const small = box(0, 0, 10, 10);
  assert.deepEqual([covered(one, one), covered(small, box(5, 0, 10, 10)), covered(small, box(5, 5, 10, 10))], [1, 0.5, 0.25]);
  assert.deepEqual([covered(small, box(10, 0, 10, 10)), covered(small, box(0, 10, 10, 10)), covered(small, box(50, 50, 10, 10))], [0, 0, 0], 'beside each other');
  assert.deepEqual([covered(box(0, 0, 100, 100), small), covered(small, box(0, 0, 100, 100))], [1, 1], 'a small one on a large one is covered whole');
  const random = chance(5);
  for (let round = 0; round < 500; round++) {
    const [a, b] = Array.from({ length: 2 }, () => box(random(60), random(60), 1 + random(60), 1 + random(60))) as [Box, Box];
    const part = covered(a, b);
    assert.ok(part === covered(b, a) && part >= 0 && part <= 1);
    assert.equal(part > 0, meets(a, b));
    if (holds(a, b) || holds(b, a)) assert.equal(part, 1);
  }
});

test('the smallest box around some', () => {
  assert.deepEqual([around([]), around([one])], [null, one]);
  assert.deepEqual(around([one, box(-50, 110, 10, 300), box(120, 90, 5, 5)]), box(-50, 90, 190, 320));
  // As many as a large board has: too many to hand over one by one.
  assert.deepEqual(around(Array.from({ length: 200_000 }, (_, n) => box(n, -n, 1, 1))), box(0, -199_999, 200_000, 200_000));
});
