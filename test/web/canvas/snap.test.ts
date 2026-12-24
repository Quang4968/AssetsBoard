/** Frames that come in line with others while they are carried, and how the canvas moves along at the edges of the page. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { meets, type Box } from '../../../src/core/box.ts';
import { pull } from '../../../src/web/canvas/edge.ts';
import { snap } from '../../../src/web/canvas/snap.ts';
import { timeOf } from '../../speed.ts';

const box = (x: number, y: number, w = 40, h = 20): Box => ({ x, y, w, h });
/** A frame from 0 to 100 and from 0 to 60. */
const still = box(0, 0, 100, 60);
const spot = (carried: Box, others = [still], reach = 6) => snap(carried, others, reach).spot;

test('left goes to left, middle to middle and right to right, from top to bottom likewise', () => {
  const far = 300;
  assert.deepEqual([4, 33, 57].map((x) => spot(box(x, far))), [[0, far], [30, far], [60, far]]);
  assert.deepEqual([-5, 24, 45].map((y) => spot(box(far, y))), [[far, 0], [far, 20], [far, 40]]);
  assert.deepEqual(spot(box(98, far)), [98, far], 'a left side does not go to a right one');
  assert.deepEqual(spot(box(32, 38)), [30, 40], 'both ways at once');
});

test('it has to come near enough, and comes to rest on whole px', () => {
  assert.deepEqual([spot(box(6, 300))[0], spot(box(6.1, 300))[0], spot(box(20, 300), [still], 24)[0]], [0, 6, 30]);
  assert.deepEqual(spot(box(210.4, 300.6)), [210, 301]);
  assert.deepEqual(spot(box(12.5, 300.5), []), [13, 301], 'with nothing to go to');
  assert.deepEqual(spot(box(33, 300, 41, 20)), [30, 300], 'the middle of a frame that is one px wider');
});

test('a guide is as long as the two frames it joins', () => {
  assert.deepEqual(snap(box(3, 300), [still], 6).guides, [{ x: 0, y: 0, w: 0, h: 320 }]);
  assert.deepEqual(snap(box(300, 38), [still], 6).guides, [{ x: 0, y: 60, w: 340, h: 0 }]);
  // Each ends where the frame comes to rest, not where the hand has it.
  assert.deepEqual(snap(box(97, 204), [still, box(100, 200, 500, 90)], 6).guides, [{ x: 100, y: 200, w: 0, h: 90 }, { x: 100, y: 200, w: 500, h: 0 }]);
  assert.deepEqual(snap(box(300, 300), [still], 6).guides, []);
});

test('the nearest line wins, and of several as near the closest frame', () => {
  assert.equal(spot(box(3, 300), [still, box(2, 900)])[0], 2);
  const column = [box(0, 0), box(0, 100), box(0, 200), box(0, 900)];
  assert.deepEqual(snap(box(3, 250), column, 6).guides, [{ x: 0, y: 200, w: 0, h: 70 }]);
  assert.deepEqual(snap(box(3, 250), column.toReversed(), 6).guides, [{ x: 0, y: 200, w: 0, h: 70 }], 'whatever comes first');
});

test('with 1500 frames in sight a step is quick', () => {
  const many = Array.from({ length: 1500 }, (_, n) => box((n % 50) * 190, Math.floor(n / 50) * 220, 100 + (n * 37) % 68, 168));
  const step = (n: number) => snap(box(n * 41.3, n * 29.7, 168, 131), many.filter((one) => meets(one, { x: -9, y: -9, w: 1e4, h: 1e4 })), 46);
  const times = Array.from({ length: 200 }, (_, n) => timeOf(() => step(n))).sort((a, b) => a - b);
  assert.ok(times[100]! < 1, `${times[100]} ms`);
});

test('boxes meet when they have a part in common, not when they only touch', () => {
  assert.deepEqual([box(99, 59), box(100, 0), box(0, 60), box(-39, -19), box(10, 10)].map((one) => meets(one, still)), [true, false, false, true, true]);
});

test('close to an edge the canvas comes along, the closer the faster', () => {
  const [size, middle] = [1000, 500];
  assert.deepEqual([500, 40, 960].map((at) => pull(at, middle, size)), [0, 0, 0]);
  assert.ok(pull(30, middle, size) > 0 && pull(970, middle, size) === -pull(30, middle, size));
  assert.ok(pull(10, middle, size) > 2 * pull(30, middle, size));
  assert.equal(pull(-200, middle, size), pull(0, middle, size), 'outside of the page it is not faster');
  assert.ok(pull(0, middle, size) <= 600, 'slowly');
});

test('whoever begins at an edge has to go closer to it first', () => {
  assert.deepEqual([8, 20, 300].map((at) => pull(at, 8, 1000)), [0, 0, 0]);
  assert.ok(pull(2, 8, 1000) > 0 && pull(0, 1, 1000) < pull(0, 40, 1000));
  assert.equal(pull(0, 0, 1000), 0);
  assert.ok(pull(999, 8, 1000) < 0, 'the other edge is as ever');
});
