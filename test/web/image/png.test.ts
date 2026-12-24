import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { blank } from '../../../src/web/image/pixels.ts';
import { encodePng } from '../../../src/web/image/png.ts';
import { BLUE, decodePng, disc, draw, RED } from './draw.ts';

/** Bands of different kinds, so that each filter of the format gets its turn. */
const KINDS: ((x: number, y: number) => number)[] = [
  (x, y) => ((x * 7919 + y * 104729) % 9) * ((x + y) % 2),
  (x) => x * 3,
  (x, y) => ((x * 31) % 251) + (y % 5),
  (x, y) => 60 * Math.sin(x / 9) + 60 * Math.sin(y / 7) + 120 + ((x * 31 + y * 17) % 7),
  (x, y) => (x < 60 ? (x * 53) % 200 : (y * 71) % 200),
];
function mixed(width: number, height: number): Pixels {
  const picture = blank(width, height);
  for (let y = 0, i = 0; y < height; y++) {
    const kind = KINDS[Math.floor(y / 30) % KINDS.length]!;
    for (let x = 0; x < width; x++, i += 4) picture.data.set([kind(x, y), kind(x + 9, y), kind(x, y + 9), kind(x + 5, y + 5)].map((value) => value % 253), i);
  }
  return picture;
}

test('a PNG gives back the same pixels, also colours under nearly empty ones', async () => {
  for (const picture of [mixed(131, 150), mixed(1, 1), mixed(1, 70), mixed(70, 1), draw(90, 64, [disc(40, 30, 25, RED, 0.02)])]) {
    const { data, width, height, colours } = decodePng(await encodePng(picture));
    assert.deepEqual([width, height, colours], [picture.width, picture.height, 4]);
    assert.deepEqual(data, picture.data);
  }
  assert.deepEqual([...decodePng(await encodePng(mixed(131, 150))).filters].sort(), [0, 1, 2, 3, 4]);
});

test('a picture without transparency is stored without it', async () => {
  const picture = draw(80, 50, [disc(40, 25, 20, RED)], BLUE);
  const { data, colours } = decodePng(await encodePng(picture));
  assert.equal(colours, 3);
  assert.deepEqual(data, picture.data);
});

test('the same picture gives the same file', async () => {
  assert.deepEqual(await encodePng(mixed(99, 130)), await encodePng(mixed(99, 130)));
});
