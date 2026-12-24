/** One stroke of a brush: what it covers, wherever and however fast the hand goes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pixels } from '../../../src/shared/types.ts';
import { colourInk, eraseInk, tintInk, type Ink } from '../../../src/web/edit/ink.ts';
import type { Mask, Point } from '../../../src/web/edit/look.ts';
import { startStroke, type Brush } from '../../../src/web/edit/stroke.ts';
import { box, draw, pixel, type Colour } from '../image/draw.ts';
import { timeOf } from '../../speed.ts';

const WHITE: Colour = [255, 255, 255];
const BLACK: Colour = [0, 0, 0];
const INK: Colour = [201, 87, 60];
const paper = (width: number, height = width) => draw(width, height, [], WHITE);
const full = (size: number, hard = 100): Brush => ({ size, hard, strength: 100 });

/** Paints through these points and returns the picture. */
function painted(before: Pixels, brush: Brush, points: [x: number, y: number, part?: number][], how: { ink?: Ink; mask?: Mask } = {}): Pixels {
  const { ink = colourInk(INK, true), mask = null } = how;
  const stroke = startStroke(before, brush, ink, mask);
  for (const [x, y, part] of points) { stroke.to({ x, y }, part); stroke.paint(); }
  return stroke.picture;
}
/** How dark a stroke in black is on white, 0 to 255. */
const dark = (picture: Pixels, x: number, y: number) => 255 - pixel(picture, x, y)[0]!;
const inBlack = { ink: colourInk(BLACK, true) };
/** How far a pixel is from a straight line between two points. */
function distance({ x, y }: Point, [ax, ay]: [number, number], [bx, by]: [number, number]): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

test('a hard brush of full strength paints exactly its colour, and beside its way every byte stays', () => {
  const before = draw(200, 160, [box(40, 0, 200, 160, [90, 140, 60], 0.5)], [180, 120, 70]);
  const [from, to]: [number, number][] = [[42.3, 50.8], [150.6, 101.2]];
  const after = painted(before, full(24), [from!, to!]);
  for (let y = 0; y < 160; y++) {
    for (let x = 0; x < 200; x++) {
      const far = distance({ x: x + 0.5, y: y + 0.5 }, from!, to!);
      if (far < 11.4) assert.deepEqual(pixel(after, x, y), [...INK, 255], `${x}, ${y}`);
      if (far > 12.6) assert.deepEqual(pixel(after, x, y), pixel(before, x, y), `${x}, ${y}`);
    }
  }
});

test('one stroke at half strength is half where it crosses itself, hard or soft', () => {
  for (const hard of [0, 60, 100]) {
    const way: [number, number][] = [[20, 60], [100, 60], [100, 20], [60, 20], [60, 100], [60, 60], [20, 60]];
    const after = painted(paper(120), { size: 24, hard, strength: 50 }, way, inBlack);
    const [crossed, once] = [dark(after, 60, 60), dark(after, 80, 60)];
    assert.ok(Math.abs(crossed - 127.5) <= 1 && Math.abs(once - 127.5) <= 1, `hardness ${hard}: ${crossed} and ${once}`);
    assert.ok(Math.max(...after.data.filter((_, i) => i % 4 === 0).map((red) => 255 - red)) <= 128, `hardness ${hard}: nowhere more`);
  }
});

test('a hand that jumps 300 px between two events leaves one even line, without beads', () => {
  for (const size of [1, 2, 3, 8, 22, 60, 200]) {
    for (const hard of [0, 40, 60, 80, 95, 100]) {
      const [width, height] = [300 + 3 * size, size + 12];
      const row = height / 2 + 0.25;
      const after = painted(paper(width, height), full(size, hard), [[size + 2, row], [size + 302, row]], inBlack);
      for (let y = 0; y < height; y++) {
        const along = Array.from({ length: 280 - size }, (_, n) => dark(after, Math.ceil(1.5 * size) + 10 + n, y));
        assert.ok(Math.max(...along) - Math.min(...along) <= 4, `size ${size}, hardness ${hard}, row ${y}: ${Math.min(...along)} to ${Math.max(...along)}`);
      }
      assert.equal(dark(after, Math.round(width / 2), Math.floor(row)), 255, `size ${size}, hardness ${hard}: full in its middle`);
    }
  }
});

test('a line is the same whether it was told in one piece or in many', () => {
  for (const hard of [0, 60, 100]) {
    const [from, to] = [[15, 20], [130, 71]] as const;
    const many = Array.from({ length: 58 }, (_, n): [number, number] => [15 + (115 * n) / 57, 20 + (51 * n) / 57]);
    const [one, other] = [painted(paper(150, 90), full(18, hard), [[...from], [...to]], inBlack), painted(paper(150, 90), full(18, hard), many, inBlack)];
    const most = one.data.reduce((sum, value, i) => Math.max(sum, Math.abs(value - other.data[i]!)), 0);
    assert.ok(most <= 1, `hardness ${hard}: ${most} apart`);
  }
});

test('a press without moving is one round dab, as large as the ring', () => {
  for (const [size, hard] of [[30, 100], [9, 100], [40, 0]] as const) {
    const after = painted(paper(60), full(size, hard), [[30, 30]], inBlack);
    let area = 0;
    for (let y = 0; y < 60; y++) {
      for (let x = 0; x < 60; x++) {
        area += dark(after, x, y) / 255;
        if (Math.hypot(x + 0.5 - 30, y + 0.5 - 30) > size / 2 + 0.5) assert.equal(dark(after, x, y), 0, `size ${size}: nothing outside of the ring`);
        assert.equal(dark(after, x, y), dark(after, y, 59 - x), 'the same to all sides');
      }
    }
    if (hard === 100) assert.ok(Math.abs(area - (Math.PI * size ** 2) / 4) < size / 20 + 0.5, `size ${size}: ${area} px`);
  }
});

test('the smallest brush colours just the pixel under the pointer, wherever on it the pointer is', () => {
  for (const [x, y] of [[7.02, 5.03], [7.5, 5.5], [7.98, 5.97]] as const) {
    const after = painted(paper(12), full(1), [[x, y]], inBlack);
    const touched = Array.from({ length: 144 }, (_, n) => n).filter((n) => dark(after, n % 12, Math.floor(n / 12)));
    assert.deepEqual(touched, [5 * 12 + 7]);
    assert.equal(dark(after, 7, 5), 255);
  }
});

test('a soft brush that goes to and fro fills a place without stripes', () => {
  const after = painted(paper(160, 120), full(40, 40), [[30, 40], [130, 40], [130, 64], [30, 64], [30, 88], [130, 88]], inBlack);
  for (let y = 40; y < 88; y++) assert.ok(dark(after, 80, y) >= 253, `row ${y}: ${dark(after, 80, y)}`);
});

test('only the chosen part takes colour, where it is half chosen by half', () => {
  const mask: Mask = { data: new Uint8ClampedArray(60 * 60), width: 60, height: 60 };
  for (let n = 0; n < 3600; n++) mask.data[n] = n % 60 < 20 ? 255 : n % 60 < 30 ? 102 : 0;
  const before = paper(60);
  const after = painted(before, full(20), [[5, 30], [55, 30]], { ...inBlack, mask });
  assert.deepEqual([10, 25, 40].map((x) => dark(after, x, 30)), [255, 102, 0]);
  for (let y = 0; y < 60; y++) for (let x = 30; x < 60; x++) assert.deepEqual(pixel(after, x, y), pixel(before, x, y));
});

test('a stroke knows when nothing came of it, and why', () => {
  const [red, none] = [draw(40, 40, [box(0, 0, 20, 40, INK)]), { data: new Uint8ClampedArray(1600), width: 40, height: 40 }];
  const came = (x: number, ink = colourInk(INK, true), mask: Mask | null = null) => {
    const stroke = startStroke(red, full(8, 50), ink, mask);
    stroke.to({ x, y: 20 });
    stroke.paint();
    return stroke.outcome();
  };
  assert.equal(came(10, colourInk(BLACK, true)), 'changed');
  assert.equal(came(10), 'same', 'it was this colour already');
  assert.equal(came(22, colourInk(INK, true)), 'same', 'half of it is on that colour, half on nothing');
  assert.equal(came(32, colourInk(BLACK, true)), 'empty', 'nothing is there, and that is locked');
  assert.equal(came(32, eraseInk), 'empty', 'nothing to take away');
  assert.equal(came(10, colourInk(BLACK, true), none), 'outside');
  assert.equal(came(-30, colourInk(BLACK, false)), 'same', 'beside the picture');
});

test('a pen that is pressed less paints thinner, and grows evenly on its way', () => {
  const after = painted(paper(140, 40), full(20), [[10, 20, 0.3], [130, 20, 1]], inBlack);
  const thick = (x: number) => Array.from({ length: 40 }, (_, y) => dark(after, x, y) / 255).reduce((sum, one) => sum + one);
  assert.deepEqual([12, 40, 70, 100, 128].map((x) => Math.round(thick(x))), [6, 10, 13, 17, 20]);
});

test('a brush of 200 px keeps up with a hand that flies over a picture of 1024 px', () => {
  const before = paper(1024);
  for (const hard of [0, 60, 100]) {
    const stroke = startStroke(before, full(200, hard), tintInk(INK, 128), null);
    const jump = (n: number) => { stroke.to({ x: 200 + (n % 3) * 300, y: 160 + 17 * n }); stroke.paint(); };
    const times = Array.from({ length: 41 }, (_, n) => timeOf(() => jump(n))).sort((a, b) => a - b);
    console.log(`    hardness ${hard}: ${times[20]!.toFixed(1)} ms for each jump of 300 px, at most ${times[40]!.toFixed(1)}`);
    assert.ok(times[20]! < 8, `${times[20]} ms`);
  }
});
