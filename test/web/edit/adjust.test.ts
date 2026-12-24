/** The sliders for colours, as arithmetic. That they equal the filters of a browser is proven in side.test.ts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isStill, recolour, STILL, type Shift } from '../../../src/web/edit/adjust.ts';
import type { Mask } from '../../../src/web/edit/look.ts';
import type { Pixels } from '../../../src/shared/types.ts';

type Pixel = readonly [red: number, green: number, blue: number, alpha: number];
/** One line of pixels. */
const line = (...pixels: Pixel[]): Pixels => ({ data: Uint8ClampedArray.from(pixels.flat()), width: pixels.length, height: 1 });
const mask = (...data: number[]): Mask => ({ data: Uint8ClampedArray.from(data), width: data.length, height: 1 });
function shifted(from: Pixels, shift: Partial<Shift>, area: Mask | null = null, [left, right] = [0, from.width]): Pixel[] {
  const to = from.data.slice();
  recolour(from, to, { ...STILL, ...shift }, area, { left, top: 0, right, bottom: 1 });
  return Array.from({ length: from.width }, (_, n) => [...to.subarray(n * 4, n * 4 + 4)] as unknown as Pixel);
}

const CLAY: Pixel = [200, 100, 50, 255];
const SEA: Pixel = [40, 120, 180, 255];

test('sliders at rest change nothing', () => {
  assert.equal(isStill(STILL), true);
  assert.equal(isStill({ ...STILL, hue: -1 }), false);
  const all = line(...Array.from({ length: 256 }, (_, n): Pixel => [n, 255 - n, (n * 7) % 256, 255]));
  assert.deepEqual(shifted(all, {}).flat(), [...all.data]);
});

test('lighter multiplies, contrast leads away from the middle', () => {
  assert.deepEqual(shifted(line(CLAY, SEA), { light: 20 }), [[240, 120, 60, 255], [48, 144, 216, 255]]);
  assert.deepEqual(shifted(line(CLAY), { light: 60 }), [[255, 160, 80, 255]], 'nothing is more than full');
  assert.deepEqual(shifted(line(CLAY), { light: -60 }), [[80, 40, 20, 255]]);
  assert.deepEqual(shifted(line(CLAY, [128, 127, 0, 255]), { contrast: 60 }), [[244, 84, 4, 255], [128, 127, 0, 255]]);
});

test('without colour a picture is grey and as light as before, and a hue turned twice by a half is itself', () => {
  assert.deepEqual(shifted(line(CLAY, SEA), { colour: -100 }), [[118, 118, 118, 255], [107, 107, 107, 255]]);
  const MUTED: Pixel = [140, 110, 100, 255];
  const [half] = shifted(line(MUTED), { hue: 180 });
  assert.ok(half![2] > half![0], `the opposite of a warm colour is a cold one: ${half}`);
  const [whole] = shifted(line(half!), { hue: 180 });
  for (const n of [0, 1, 2] as const) assert.ok(Math.abs(whole![n] - MUTED[n]) <= 1, `${whole}`);
  assert.deepEqual(shifted(line([90, 90, 90, 255]), { colour: 100, hue: 77 }), [[90, 90, 90, 255]], 'grey has no hue to turn');
});

test('alpha stays, and see-through edges keep their full colour', () => {
  assert.deepEqual(shifted(line([200, 100, 50, 3], [200, 100, 50, 0]), { light: 20 }), [[240, 120, 60, 3], [200, 100, 50, 0]]);
});

test('with an area only that changes, and its soft edge by as much as it belongs to it', () => {
  assert.deepEqual(shifted(line(CLAY, CLAY, CLAY), { light: 20 }, mask(0, 255, 128)), [CLAY, [240, 120, 60, 255], [220, 110, 55, 255]]);
  assert.deepEqual(shifted(line([250, 60, 60, 255]), { colour: 100 }, mask(128)), [[253, 40, 40, 255]], 'half of the way to the fullest red there is, not beyond');
});

test('the same picture with other sliders is made anew from where it began', () => {
  const from = line(CLAY, SEA);
  const to = from.data.slice();
  const part = { left: 0, top: 0, right: 2, bottom: 1 };
  for (const light of [60, -60, 10]) recolour(from, to, { ...STILL, light }, null, part);
  assert.deepEqual([...to], shifted(from, { light: 10 }).flat());
  assert.deepEqual([...from.data], [...CLAY, ...SEA], 'and the one it began with is as it was');
});

test('only the part that an area reaches is written', () => {
  assert.deepEqual(shifted(line(CLAY, CLAY, CLAY), { light: 20 }, null, [1, 2]), [CLAY, [240, 120, 60, 255], CLAY]);
});
