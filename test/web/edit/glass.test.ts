import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasGlass, solid } from '../../../src/web/edit/glass.ts';
import type { Mask } from '../../../src/web/edit/look.ts';
import { BLUE, box, disc, draw, glow, pixel, RED, ring, withHaze } from '../image/draw.ts';

/** Solid with a pane in the middle that lets half of the light through. */
const window = (pane = 0.5) => {
  const [frame, inside] = [draw(100, 100, [box(10, 10, 90, 90, RED)]), draw(100, 100, [box(30, 30, 70, 70, BLUE, pane)])];
  for (let y = 30; y < 70; y++) for (let x = 30; x < 70; x++) frame.data.set(pixel(inside, x, y), (y * 100 + x) * 4);
  return frame;
};
const half = (left: number, right: number): Mask =>
  ({ data: Uint8ClampedArray.from({ length: 100 * 100 }, (_, p) => (p % 100 >= left && p % 100 < right ? 255 : 0)), width: 100, height: 100 });

test('a pane that shows the ground is glass, a solid item is not', () => {
  assert.equal(hasGlass(window(), null), true);
  assert.equal(hasGlass(window(1), null), false);
  assert.equal(hasGlass(draw(100, 100, [disc(50, 50, 40, RED)]), null), false);
  assert.equal(hasGlass(draw(100, 100, []), null), false);
});

test('thin wires are no glass, though most of what they are is soft edge', () => {
  const wires = draw(200, 200, [30, 45, 60, 75, 90].map((radius) => ring(100, 100, radius, 2, RED)));
  const soft = wires.data.filter((alpha, i) => i % 4 === 3 && alpha > 40 && alpha < 236).length;
  const seen = wires.data.filter((alpha, i) => i % 4 === 3 && alpha > 4).length;
  assert.ok(soft > seen * 0.08, 'counted alone the edges would be enough');
  assert.equal(hasGlass(wires, null), false);
});

test('with an area only what lies in it is asked', () => {
  assert.equal(hasGlass(window(), half(0, 30)), false);
  assert.equal(hasGlass(window(), half(30, 50)), true);
});

test('made solid, the pane is whole and has something pale behind it', () => {
  const made = solid(window(), null);
  assert.deepEqual(pixel(made, 50, 50), [138, 153, 221, 255]);
  assert.deepEqual(pixel(made, 30, 30), [138, 153, 221, 255], 'right to its frame');
  assert.deepEqual([pixel(made, 20, 20), pixel(made, 5, 5)], [[...RED, 255], [0, 0, 0, 0]]);
  assert.equal(hasGlass(made, null), false);
});

test('the soft edge of an item stays as it is, without a pale seam', () => {
  const item = draw(100, 100, [disc(50, 50, 40, RED)]);
  assert.deepEqual(solid(item, null), item);
  const bowl = draw(100, 100, [disc(50, 50, 40, BLUE, 0.6)]);
  assert.deepEqual([pixel(bowl, 50, 50)[3], pixel(bowl, 18, 26)[3]], [153, 76], 'a pixel that the bowl covers by half');
  const made = solid(bowl, null);
  assert.equal(pixel(made, 50, 50)[3], 255);
  assert.ok(Math.abs(pixel(made, 18, 26)[3]! - 128) < 2, `is still covered by half: ${pixel(made, 18, 26)}`);
});

test('what fades out does not turn into a cloud', () => {
  const dirty = withHaze(draw(60, 60, [box(20, 20, 40, 40, RED)]));
  assert.ok(solid(dirty, null).data.every((value, i) => i % 4 !== 3 || value === 255 || value <= 2));
  const lamp = draw(100, 100, [glow(50, 50, 45, RED, 0.3)]);
  assert.ok(pixel(solid(lamp, null), 50, 90)[3]! <= pixel(lamp, 50, 90)[3]!);
});

test('only the area is made solid, and its soft edge as far as it belongs to it', () => {
  const area = half(30, 50);
  for (let y = 0; y < 100; y++) area.data[y * 100 + 50] = 128;
  const from = window();
  const made = solid(from, area);
  assert.deepEqual([pixel(made, 40, 50), pixel(made, 60, 50)], [[138, 153, 221, 255], pixel(from, 60, 50)]);
  const between = pixel(made, 50, 50)[3]!;
  assert.ok(between > 180 && between < 200, `half way between see-through and solid: ${between}`);
});
