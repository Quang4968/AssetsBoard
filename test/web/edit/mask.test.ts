import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Mask, Point } from '../../../src/web/edit/look.ts';
import { boxOf, grown, inverse, isEmpty, joined, maskOf, shrunk, softened, within } from '../../../src/web/edit/mask.ts';

const size = (width: number, height = width) => ({ width, height });
const line = (...points: [number, number][]): Point[] => points.map(([x, y]) => ({ x, y }));
const boxed = (left: number, top: number, right: number, bottom: number) => line([left, top], [right, top], [right, bottom], [left, bottom]);
const round = (x: number, y: number, radius: number) =>
  Array.from({ length: 200 }, (_, n) => ({ x: x + radius * Math.cos(n / 100 * Math.PI), y: y + radius * Math.sin(n / 100 * Math.PI) }));
const at = ({ data, width }: Mask, x: number, y: number) => data[y * width + x]!;
const area = ({ data }: Mask) => data.reduce((sum, share) => sum + share, 0) / 255;
const row = ({ data, width }: Mask, y: number) => [...data.subarray(y * width, (y + 1) * width)];

test('a line around a box chooses that box, and half of a pixel that it halves', () => {
  const mask = within(boxed(2, 1, 5.5, 4), size(8, 6));
  assert.deepEqual(row(mask, 0), Array(8).fill(0));
  for (const y of [1, 2, 3]) assert.deepEqual(row(mask, y), [0, 0, 255, 255, 255, 128, 0, 0]);
  assert.equal(area(within(boxed(2, 1, 5, 4), size(8, 6))), 9);
});

test('it does not matter which way round the line goes, or where it begins', () => {
  const points = [...round(20, 18, 11.3), ...line([33, 30])];
  const mask = within(points, size(40));
  assert.deepEqual(within([...points].reverse(), size(40)).data, mask.data);
  const elsewhere = within([...points.slice(70), ...points.slice(0, 70)], size(40));
  assert.ok(elsewhere.data.every((share, i) => Math.abs(share - mask.data[i]!) <= 1));
});

test('a round line has a smooth edge and holds as much as a circle', () => {
  const mask = within(round(40.3, 39.6, 30), size(80));
  assert.ok(Math.abs(area(mask) - Math.PI * 900) < 2, `${area(mask)}`);
  const soft = mask.data.filter((share) => share > 20 && share < 235).length;
  assert.ok(soft > 120, `${soft} soft pixels`);
});

test('a line that leaves the picture chooses what of it lies inside, as if the picture were larger', () => {
  for (const points of [round(3, 4, 20), round(38, 30, 25), line([-300, 5.3], [70, 9.8], [15, 500]), line([-5, -5], [60, 3], [-9, 12])]) {
    const mask = within(points, size(40, 30));
    const larger = within(points.map(({ x, y }) => ({ x: x + 20, y: y + 20 })), size(80, 70));
    for (let y = 0; y < 30; y++) for (let x = 0; x < 40; x++) assert.ok(Math.abs(at(mask, x, y) - at(larger, x + 20, y + 20)) <= 1, `${x}, ${y}`);
  }
  assert.equal(area(within(boxed(-10, -10, 90, 90), size(40, 30))), 1200, 'around all of it');
  assert.ok(isEmpty(within(boxed(50, 5, 90, 20), size(40, 30))), 'beside it');
});

test('a line that goes round twice leaves no hole, and both halves of an eight are chosen', () => {
  const twice = within([...round(30, 30, 20), ...round(30, 30, 14)], size(60));
  assert.ok(Math.abs(area(twice) - Math.PI * 400) < 4, `${area(twice)}`);
  const eight = within(line([5, 5], [35, 35], [35, 5], [5, 35]), size(40));
  assert.deepEqual([at(eight, 8, 20), at(eight, 32, 20), at(eight, 20, 8), at(eight, 20, 32)], [255, 255, 0, 0]);
});

test('a line around nothing is no area', () => {
  for (const points of [[], line([3, 3]), line([3, 3], [9, 9]), line([2, 2], [9, 9], [2, 2])]) assert.ok(isEmpty(within(points, size(12))));
});

test('more, less, and only what lies in both', () => {
  const [a, b] = [within(boxed(0, 0, 6, 4), size(10, 4)), within(boxed(4, 0, 10, 4), size(10, 4))];
  assert.deepEqual(row(joined(a, b, 'more'), 1), Array(10).fill(255));
  assert.deepEqual(row(joined(a, b, 'less'), 1), [255, 255, 255, 255, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(row(joined(a, b, 'both'), 1), [0, 0, 0, 0, 255, 255, 0, 0, 0, 0]);
  assert.deepEqual(joined(a, b, 'new').data, b.data);
});

test('grows and shrinks by one px on all sides, round at the corners', () => {
  const mask = within(boxed(4, 4, 10, 9), size(16));
  const larger = grown(mask);
  assert.deepEqual([at(larger, 3, 6), at(larger, 10, 6), at(larger, 6, 3), at(larger, 6, 9), at(larger, 2, 6), at(larger, 11, 6)], [255, 255, 255, 255, 0, 0]);
  assert.ok(at(larger, 3, 3) > 150 && at(larger, 3, 3) < 230, `${at(larger, 3, 3)} at the corner`);
  assert.equal(area(shrunk(mask)), 4 * 3);
  const half = within(boxed(4, 4, 10.5, 9), size(16));
  assert.deepEqual([at(grown(half), 11, 6), at(shrunk(half), 9, 6)], [128, 128], 'a soft edge stays as soft');
});

test('what touches the border of the picture keeps touching it', () => {
  const mask = within(boxed(-3, -3, 6, 20), size(16));
  assert.deepEqual(row(shrunk(mask), 0), [255, 255, 255, 255, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(row(shrunk(mask), 15), row(shrunk(mask), 0));
  const all = maskOf(size(9, 7), 255);
  for (const change of [grown, shrunk, softened]) assert.deepEqual(change(all).data, all.data);
  assert.ok(isEmpty(inverse(all)));
});

test('a line of one px grows to three, and is gone when it shrinks', () => {
  for (const thin of [boxed(0, 7, 16, 8), boxed(7, 0, 8, 16)]) {
    const mask = within(thin, size(16));
    assert.equal(area(mask), 16);
    assert.equal(area(grown(mask)), 48);
    assert.ok(isEmpty(shrunk(mask)));
    assert.ok(!isEmpty(softened(mask)), 'a softer one is still there');
  }
});

test('a softer edge fades on both sides of where it was, and nothing is lost', () => {
  const mask = within(boxed(20, 0, 60, 8), size(80, 8));
  const once = row(softened(mask), 4).slice(17, 23);
  assert.deepEqual(once, [0, 0, 64, 191, 255, 255]);
  const soft = softened(mask, 4);
  assert.ok(at(soft, 17, 4) > 5 && at(soft, 22, 4) < 250 && at(soft, 19, 4) < 128 && at(soft, 20, 4) > 128);
  assert.ok(Math.abs(area(soft) - area(mask)) < 1, `${area(soft)}`);
});

test('no function changes the mask it is given', () => {
  const mask = within(round(8, 8, 5), size(16));
  const was = mask.data.slice();
  for (const make of [grown, shrunk, softened, inverse, (one: Mask) => joined(one, maskOf(one, 200), 'less')]) assert.notEqual(make(mask).data, mask.data);
  assert.deepEqual(mask.data, was);
});

test('the box around a part holds its faintest pixel, and there is none around nothing', () => {
  const mask = maskOf(size(6, 4));
  assert.equal(boxOf(mask), null);
  mask.data[1 * 6 + 4] = 1;
  mask.data[2 * 6 + 2] = 255;
  assert.deepEqual(boxOf(mask), { left: 2, top: 1, right: 5, bottom: 3 });
  assert.deepEqual(boxOf(maskOf(size(1), 255)), { left: 0, top: 0, right: 1, bottom: 1 });
});
