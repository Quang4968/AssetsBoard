/** Two versions of one picture that lost a part of their edge: they are laid on each other where they show the same. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchOf } from '../../../src/web/image/match.ts';
import { crop, type Pixels } from '../../../src/web/image/pixels.ts';
import { BLUE, box, BROWN, COLOURS, disc, draw, glow, GOLD, PINK, RED, ring, withHaze } from './draw.ts';

const bear = (): Pixels => withHaze(draw(180, 220, [
  disc(50, 40, 28, BROWN), disc(130, 40, 28, BROWN), disc(90, 130, 80, BROWN), glow(70, 100, 60, GOLD, 0.8), disc(65, 90, 6, RED), disc(110, 92, 6, RED), ring(90, 150, 40, 5, PINK), box(20, 190, 60, 200, BLUE),
]));
const part = (picture: Pixels, left: number, top: number, right: number, bottom: number) => crop(picture, { left, top, right: picture.width - right, bottom: picture.height - bottom });

test('a picture that was cut at its edges is found where it was', () => {
  for (const [left, top, right, bottom] of [[0, 0, 0, 0], [12, 0, 0, 0], [0, 0, 9, 0], [0, 17, 0, 0], [7, 11, 3, 5], [30, 40, 5, 0]] as const) {
    const whole = bear();
    assert.deepEqual(matchOf(whole, part(whole, left, top, right, bottom)), { x: left, y: top }, `${left} ${top} ${right} ${bottom}`);
    const found = matchOf(part(whole, left, top, right, bottom), whole);
    assert.deepEqual([0 - found.x, 0 - found.y], [left, top], 'also when the older one is the smaller one');
  }
});

test('also when it is wider and lower at once, has other colours, or a part of it is another one', () => {
  const whole = bear();
  assert.deepEqual(matchOf(part(whole, 10, 0, 4, 0), part(whole, 0, 6, 0, 8)), { x: -10, y: 6 });
  const red = part(whole, 8, 5, 0, 0);
  for (let i = 0; i < red.data.length; i += 4) red.data.set([red.data[i + 2]!, red.data[i]! / 2, 255 - red.data[i + 1]!], i);
  assert.deepEqual(matchOf(whole, red), { x: 8, y: 5 });
  const other = part(whole, 8, 5, 0, 0);
  other.data.set(draw(other.width, 90, [], GOLD).data, 0);
  assert.deepEqual(matchOf(whole, other), { x: 8, y: 5 });
});

test('a small part of a large picture is found, though not every place is tried', () => {
  const toys = draw(640, 520, Array.from({ length: 60 }, (_, n) => disc((n * 137) % 640, (n * 211) % 520, 12 + (n * 7) % 40, COLOURS[n % COLOURS.length]!)));
  for (const [left, top, width, height] of [[310, 190, 150, 200], [13, 301, 210, 90], [401, 7, 120, 130], [55, 66, 400, 111]] as const) {
    assert.deepEqual(matchOf(toys, crop(toys, { left, top, right: left + width, bottom: top + height })), { x: left, y: top }, `${left} ${top}`);
  }
});
