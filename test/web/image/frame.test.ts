import assert from 'node:assert/strict';
import { test } from 'node:test';
import { framed, tidy } from '../../../src/web/image/frame.ts';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { bounds } from '../../../src/web/image/pixels.ts';
import { BLUE, box, disc, draw, pixel, RED, withHaze } from './draw.ts';

const size = (picture: Pixels | null) => picture && [picture.width, picture.height];

test('a picture from outside is trimmed when it is see-through, and never grows', () => {
  const picture = withHaze(draw(200, 150, [box(40, 50, 140, 100, RED)]));
  assert.deepEqual(size(tidy(picture, 1000)), [102, 52]);
  assert.deepEqual(size(tidy(picture, 51)), [51, 26]);
  assert.deepEqual(size(tidy(draw(200, 150, [], RED), 1000)), [200, 150]);
  assert.deepEqual(size(tidy(draw(200, 150, [box(40, 50, 140, 100, RED)], BLUE), 100)), [100, 75]);
  assert.equal(tidy(withHaze(draw(50, 50, [])), 100), null);
});

test('trimming keeps thin lines and ignores lonely pixels', () => {
  const picture = draw(200, 100, [disc(60, 50, 30, RED), box(90, 50, 180, 51, RED), box(195, 5, 196, 6, BLUE)]);
  assert.deepEqual(bounds(picture), { left: 30, top: 20, right: 179, bottom: 81 });
  assert.deepEqual(size(tidy(picture, 1000)), [151, 63]);
  assert.deepEqual(pixel(tidy(picture, 1000)!, 150, 31), [...RED, 255], 'the very end of the line is inside');
  assert.deepEqual(bounds(draw(9, 9, [box(4, 4, 5, 5, RED)])), { left: 4, top: 4, right: 5, bottom: 5 });
});

test('trimming never reaches outside the picture', () => {
  assert.deepEqual(size(tidy(draw(100, 80, [box(0, 0, 100, 40, RED)]), 500)), [100, 41]);
});

test('an exported picture has the asked size as its longest side', () => {
  const picture = draw(120, 80, [box(1, 1, 119, 79, RED)]);
  const plain = { square: false, margin: 10 };
  assert.deepEqual(size(framed(picture, { size: 60, ...plain })), [60, 40]);
  assert.deepEqual(size(framed(picture, { size: 500, ...plain })), [120, 80]);
  assert.equal(framed(picture, { size: null, ...plain }), picture);
});

test('a square holds the picture in the middle, with the margin around it', () => {
  const picture = draw(120, 80, [], RED);
  const asked = framed(picture, { size: 100, square: true, margin: 10 });
  assert.deepEqual([size(asked), bounds(asked)], [[100, 100], { left: 10, top: 23, right: 90, bottom: 76 }]);
  const small = framed(picture, { size: 400, square: true, margin: 10 });
  assert.deepEqual([size(small), bounds(small)], [[400, 400], { left: 140, top: 160, right: 260, bottom: 240 }]);
  const own = framed(picture, { size: null, square: true, margin: 10 });
  assert.deepEqual([size(own), bounds(own)], [[150, 150], { left: 15, top: 35, right: 135, bottom: 115 }]);
  assert.deepEqual(size(framed(picture, { size: null, square: true, margin: 0 })), [120, 120]);
});
