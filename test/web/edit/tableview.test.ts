/** Where the picture lies on the table: worked out without a page. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Camera } from '../../../src/web/edit/overlay.ts';
import { fitted, kept, nextStep, resized, snapped, swapped, wheelZoom, zoomed } from '../../../src/web/edit/tableview.ts';

const TABLE = { width: 1000, height: 700 };
const size = (width: number, height = width) => ({ width, height });
/** The point of the picture under a point of the table. */
const under = ({ x, y, scale }: Camera, at: { x: number; y: number }) => [(at.x - x) / scale, (at.y - y) / scale].map((one) => Math.round(one * 1000) / 1000);

test('all of a picture is shown in the middle, with room below it for the buttons', () => {
  const picture = size(800, 1200);
  const { x, y, scale } = fitted(picture, TABLE);
  const [left, right] = [x, TABLE.width - x - picture.width * scale];
  const [above, below] = [y, TABLE.height - y - picture.height * scale];
  assert.ok(Math.abs(left - right) < 0.001 && left > 0);
  assert.deepEqual([above, below], [20, 64]);
});

test('a small picture grows, but not more than four times', () => {
  assert.equal(fitted(size(300), TABLE).scale, (700 - 44 - 40) / 300);
  assert.equal(fitted(size(40), TABLE).scale, 4);
});

test('where the buttons take two lines there is room for both, and in a low table for one', () => {
  const below = (width: number, height: number) => { const { y, scale } = fitted(size(300, 1200), { width, height }); return Math.round(height - y - 1200 * scale); };
  assert.deepEqual([below(1000, 700), below(690, 700), below(502, 482), below(440, 482), below(702, 332)], [64, 64, 96, 64, 54]);
});

test('a very low table gives the room to the picture, and a huge picture is still seen whole', () => {
  const low = fitted(size(500), size(1000, 200));
  assert.ok(500 * low.scale >= 180, `${500 * low.scale} of 200 px`);
  const huge = fitted(size(8192), size(400, 200));
  assert.ok(huge.x > 0 && huge.x + 8192 * huge.scale < 400 && huge.y + 8192 * huge.scale < 200);
  for (const table of [size(1), size(20, 5)]) assert.ok(fitted(size(500), table).scale > 0, 'even where there is no room at all');
});

test('zooming keeps what is under the pointer, down to a tenth and up to 32 times', () => {
  const from = { x: 120, y: 40, scale: 0.5 };
  const at = { x: 333, y: 222 };
  for (const wish of [0.2, 0.75, 6]) {
    const next = zoomed(from, wish, at, 0.5);
    assert.deepEqual([next.scale, under(next, at)], [wish, under(from, at)]);
  }
  assert.deepEqual([zoomed(from, 0.001, at, 0.5).scale, zoomed(from, 900, at, 0.5).scale], [0.1, 32]);
  assert.equal(zoomed(from, 0.001, at, 0.03).scale, 0.03, 'a huge picture can always be seen whole');
});

test('the keys go from one round number to the next', () => {
  assert.deepEqual([nextStep(0.57, 1), nextStep(0.57, -1), nextStep(1, 1), nextStep(1, -1)], [0.65, 0.5, 1.25, 0.8]);
  assert.deepEqual([nextStep(32, 1), nextStep(0.65 * 1.001, 1)], [32, 0.8]);
  assert.ok(nextStep(0.1, -1) < 0.1, 'as far as the picture allows');
});

test('one event of a wheel never makes it more than 1.6 times as large or as small', () => {
  for (const isPinch of [true, false]) for (const delta of [1, 8, 49, 50, 120, 1000, 1e6]) {
    const [larger, smaller] = [wheelZoom(-delta, isPinch), wheelZoom(delta, isPinch)];
    assert.ok(larger > 1 && larger <= 1.6 && smaller < 1 && smaller >= 1 / 1.6, `${delta}: ${larger}, ${smaller}`);
  }
  assert.ok(Math.abs(wheelZoom(-10, true) - Math.exp(0.1)) < 1e-9, 'a pinch goes with the fingers');
  assert.ok(wheelZoom(-100, true) < 1.35, 'one notch of a wheel with Ctrl is no pinch');
});

test('wherever the picture is moved, the middle of the table lies on it', () => {
  for (const picture of [size(30), size(400, 2000)]) for (const scale of [0.1, 1, 32]) for (const x of [-1e6, -300, 0, 1e6]) for (const y of [-1e6, 50, 1e6]) {
    const [px, py] = under(kept({ x, y, scale }, picture, TABLE), { x: 500, y: 350 });
    assert.ok(px! >= 0 && px! <= picture.width && py! >= 0 && py! <= picture.height, `${picture.width} at ${scale}: ${px}, ${py}`);
  }
  const fine = { x: 100, y: -50, scale: 1 };
  assert.deepEqual(kept(fine, size(800), TABLE), fine, 'nothing moves without need');
  assert.deepEqual(kept(fitted(size(20, 3000), TABLE), size(20, 3000), TABLE), fitted(size(20, 3000), TABLE), 'also a thin one shown whole');
});

test('a table of another size shows the same in its middle, and so does a picture of another size', () => {
  const from = { x: -200, y: 30, scale: 2 };
  assert.deepEqual(under(resized(from, TABLE, size(640, 900)), { x: 320, y: 450 }), under(from, { x: 500, y: 350 }));
  const turned = swapped(from, size(300, 500), size(500, 300));
  assert.deepEqual([turned.x + 500, turned.y + 300], [from.x + 300, from.y + 500], 'their middles lie on each other');
});

test('it lies on whole px of the screen', () => {
  assert.deepEqual(snapped({ x: 10.3, y: 4.74, scale: 3 }, 1), { x: 10, y: 5, scale: 3 });
  assert.deepEqual(snapped({ x: 10.3, y: 4.74, scale: 3 }, 2), { x: 10.5, y: 4.5, scale: 3 });
});
