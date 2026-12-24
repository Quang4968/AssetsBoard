import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fit, resize } from '../../../src/web/image/resize.ts';
import { BLUE, box, BROWN, disc, draw, mass, pixel, RED, share } from './draw.ts';

test('the longest side decides, nothing grows, nothing disappears', () => {
  assert.deepEqual(fit(400, 200, 100), { width: 100, height: 50 });
  assert.deepEqual(fit(200, 401, 100), { width: 50, height: 100 });
  assert.deepEqual(fit(80, 60, 100), { width: 80, height: 60 });
  assert.deepEqual(fit(3000, 2, 100), { width: 100, height: 1 });
});

test('one colour stays that colour, up to the border', () => {
  const plain = draw(97, 61, [], RED);
  for (const [width, height] of [[50, 31], [13, 9], [96, 60], [1, 1], [200, 130]]) {
    const { data } = resize(plain, width!, height!);
    for (let i = 0; i < data.length; i += 4) assert.deepEqual([...data.subarray(i, i + 4)], [...RED, 255]);
  }
});

test('what lies under empty pixels never shows up', () => {
  const picture = draw(120, 120, [disc(60, 60, 41, RED)]);
  for (let i = 0; i < picture.data.length; i += 4) if (!picture.data[i + 3]) picture.data.set([0, 255, 0], i);
  for (const side of [97, 53, 30, 11]) {
    const small = resize(picture, side, side);
    for (let i = 0; i < small.data.length; i += 4) {
      const [red, green, blue, alpha] = small.data.subarray(i, i + 4) as unknown as [number, number, number, number];
      if (!alpha) assert.deepEqual([red, green, blue], [0, 0, 0]);
      // The fainter a pixel, the coarser its colour is stored: compare what the eye gets.
      else assert.ok([red - RED[0], green - RED[1], blue - RED[2]].every((d) => Math.abs(d) * alpha <= 2 * 255), `${red} ${green} ${blue} ${alpha}`);
    }
  }
});

test('thin wires stay, and the item keeps its weight', () => {
  // One pixel wide, eight times smaller, at every distance from the middle of a new pixel.
  const places = [20, 53, 86, 119, 152, 185, 218, 251];
  const upright = resize(draw(280, 120, places.map((x) => box(x, 0, x + 1, 120, BROWN))), 35, 15);
  const level = resize(draw(120, 280, places.map((y) => box(0, y, 120, y + 1, BLUE))), 15, 35);
  for (const place of places) {
    const at = Math.floor(place / 8);
    for (let n = 0; n < 15; n++) {
      const [x, y] = [[at - 1, at, at + 1].map((x) => pixel(upright, x, n)[3]!), [at - 1, at, at + 1].map((y) => pixel(level, n, y)[3]!)];
      for (const three of [x, y]) assert.ok(Math.max(...three) >= 18, `wire at ${place}: ${three}`);
    }
  }
  const item = draw(300, 300, [disc(140, 150, 90, RED, 0.7), disc(150, 150, 40, BLUE)]);
  assert.ok(Math.abs(mass(resize(item, 75, 75)) * 16 / mass(item) - 1) < 0.01);
});

test('no faint ring around an item', () => {
  const small = resize(draw(400, 400, [disc(200, 200, 120, RED)]), 100, 100);
  for (let y = 0; y < 100; y++) for (let x = 0; x < 100; x++) if (Math.hypot(x - 49.6, y - 49.6) > 33) assert.equal(pixel(small, x, y)[3], 0);
  assert.ok(share(small, RED) > 0.99);
});

test('the same picture gives the same bytes', () => {
  const picture = draw(211, 173, [disc(100, 90, 70, RED, 0.8), disc(120, 80, 30, BLUE)]);
  assert.deepEqual(resize(picture, 64, 52), resize(picture, 64, 52));
  assert.equal(resize(picture, 211, 173), picture);
});
