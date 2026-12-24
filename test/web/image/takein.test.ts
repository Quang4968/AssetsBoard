import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { takeApart } from '../../../src/web/image/takein.ts';
import type { Colour, Shape } from './draw.ts';
import { BLUE, box, BROWN, COLOURS, disc, draw, glow, GOLD, GREEN, mass, PINK, pixel, RED, ring, share, withHaze } from './draw.ts';

// A sheet of 3 x 2 cells of 100 px.
const [W, H] = [300, 200];
const middle = (n: number): [number, number] => [50 + 100 * (n % 3), 50 + 100 * Math.floor(n / 3)];
const discs = (count: number, radius = 34, [right, down]: [number, number] = [0, 0]) =>
  COLOURS.slice(0, count).map((colour, n) => disc(middle(n)[0] + right, middle(n)[1] + down, radius, colour));
const sheet = (shapes: Shape[]) => withHaze(draw(W, H, shapes));
const sizes = (cuts: (Pixels | null)[]) => cuts.map((cut) => (cut ? `${cut.width}x${cut.height}` : null));
function holds(cut: Pixels | null | undefined, colour: Colour, least = 0.93): void {
  assert.ok(cut && share(cut, colour) > least, `${cut ? share(cut, colour).toFixed(2) : 'nothing'} of ${colour}`);
}

test('six items come back in order, trimmed to their pixels with one empty pixel around', () => {
  const picture = sheet(COLOURS.map((colour, n) => box(20 + 100 * (n % 3), 30 + 100 * Math.floor(n / 3), 80 + 100 * (n % 3), 71 + 100 * Math.floor(n / 3), colour)));
  const before = picture.data.slice();
  const { cuts, transparent, doubts } = takeApart(picture, 3, 2, 6);
  assert.deepEqual(sizes(cuts), Array(6).fill('62x43'));
  assert.deepEqual([transparent, doubts], [true, []]);
  cuts.forEach((cut, n) => {
    assert.deepEqual(pixel(cut!, 1, 1), [...COLOURS[n]!, 255]);
    assert.deepEqual([pixel(cut!, 0, 0), pixel(cut!, 61, 42), pixel(cut!, 0, 20)], Array(3).fill([0, 0, 0, 0]));
  });
  assert.deepEqual(picture.data, before, 'the picture itself is not touched');
});

test('visible pixels are copied as they are, also soft and see-through ones', () => {
  const glass = draw(120, 120, [disc(60, 60, 40, BLUE, 0.4), ring(60, 60, 40, 4, BROWN)]);
  const { cuts: [cut] } = takeApart(glass, 1, 1, 1);
  const shift = 60 - (cut!.width - 1) / 2;
  let compared = 0;
  for (let y = 0; y < cut!.height; y++) {
    for (let x = 0; x < cut!.width; x++) {
      if (!pixel(cut!, x, y)[3]) continue;
      assert.deepEqual(pixel(cut!, x, y), pixel(glass, x + shift, y + shift));
      compared++;
    }
  }
  assert.ok(compared > 5000);
});

test('a shifted grid still gives every item its own cell', () => {
  for (const move of [[14, 0], [-14, 9], [0, -15], [13, 13]] as [number, number][]) {
    const { cuts, doubts } = takeApart(sheet(discs(6, 32, move)), 3, 2, 6);
    cuts.forEach((cut, n) => holds(cut, COLOURS[n]!));
    assert.deepEqual(doubts, []);
  }
});

test('the second piece of a shifted item is not taken for its neighbour', () => {
  // The right piece of the gold pair stands on the even split: a narrow gap on its left, the wide one between two items on its right.
  const { cuts, doubts } = takeApart(sheet([...discs(3), disc(62, 150, 20, GOLD), disc(101, 150, 11, GOLD), disc(172, 150, 32, PINK), disc(262, 150, 32, BROWN)]), 3, 2, 6);
  assert.equal(cuts[3]!.width, 101 - 62 + 20 + 11 + 1 + 2);
  cuts.forEach((cut, n) => holds(cut, COLOURS[n]!));
  assert.deepEqual(doubts, []);
});

test('items of one row stand closer together than those of the other', () => {
  const upper = [disc(62, 45, 30, RED), disc(140, 45, 40, GREEN), disc(228, 45, 38, BLUE)];
  const lower = [disc(40, 150, 38, GOLD), disc(126, 150, 40, PINK), disc(222, 150, 46, BROWN)];
  const { cuts, doubts } = takeApart(sheet([...upper, ...lower]), 3, 2, 6);
  cuts.forEach((cut, n) => holds(cut, COLOURS[n]!));
  assert.deepEqual(doubts, []);
});

test('five items: the last cell is empty, and that is fine only when five were asked for', () => {
  for (const left of [0, -5]) {
    const { cuts, doubts } = takeApart(sheet(discs(5, 43, [left, 0])), 3, 2, 5);
    assert.equal(cuts.length, 6);
    cuts.slice(0, 5).forEach((cut, n) => holds(cut, COLOURS[n]!));
    assert.equal(cuts[5], null);
    assert.deepEqual(doubts, []);
  }
  assert.deepEqual(takeApart(sheet(discs(5)), 3, 2, 6).doubts, ['other count']);
});

test('two items in the middle of the last row are the fourth and the fifth', () => {
  const { cuts, doubts } = takeApart(sheet([...discs(3), disc(100, 150, 34, GOLD), disc(200, 150, 34, PINK)]), 3, 2, 5);
  cuts.slice(0, 5).forEach((cut, n) => holds(cut, COLOURS[n]!));
  assert.equal(cuts[5], null);
  assert.deepEqual(doubts, []);
});

test('something in a cell that should be empty is handed over and marked', () => {
  const { cuts, doubts } = takeApart(sheet(discs(6)), 3, 2, 5);
  holds(cuts[5], BROWN);
  assert.deepEqual(doubts, ['other count', 'unused cell']);
});

test('two pieces in one cell stay together', () => {
  const { cuts, doubts } = takeApart(sheet([disc(30, 60, 18, RED), disc(72, 40, 18, RED), ...discs(6).slice(1), box(25, 110, 33, 130, GOLD)]), 3, 2, 6);
  assert.equal(cuts[0]!.width, 72 + 18 - (30 - 18) + 1 + 2);
  assert.ok(Math.abs(mass(cuts[0]!) - 2 * Math.PI * 18 ** 2) < 40);
  assert.deepEqual(doubts, []);
});

test('a neighbour that leans into the box is not cut in with it', () => {
  // The green bar reaches over the cell line, above the red disc and inside its box.
  const { cuts, doubts } = takeApart(sheet([disc(56, 56, 40, RED), box(86, 8, 180, 22, GREEN), box(130, 22, 180, 80, GREEN), ...discs(6).slice(2)]), 3, 2, 6);
  assert.equal(share(cuts[0]!, GREEN), 0);
  assert.equal(share(cuts[1]!, RED), 0);
  assert.equal(cuts[1]!.width, 96, 'the bar is whole');
  assert.deepEqual(doubts, []);
});

test('items that touch are cut apart at the contact and marked', () => {
  const beside = takeApart(sheet([disc(56, 50, 45, RED), disc(144, 50, 46, GREEN), ...discs(6).slice(2)]), 3, 2, 6);
  const below = takeApart(sheet([disc(50, 54, 46, RED), ...discs(3).slice(1), disc(50, 146, 47, GOLD), ...discs(6).slice(4)]), 3, 2, 6);
  const four = takeApart(sheet([disc(56, 56, 46, RED), disc(146, 56, 46, GREEN), discs(3)[2]!, disc(56, 146, 46, GOLD), disc(146, 146, 46, PINK), discs(6)[5]!]), 3, 2, 6);
  for (const { cuts, doubts } of [beside, below, four]) {
    cuts.forEach((cut, n) => holds(cut, COLOURS[n]!, 0.96));
    assert.deepEqual(doubts, ['touching']);
  }
  const { cuts } = takeApart(sheet([box(8, 10, 100, 90, RED), box(100, 10, 192, 90, GREEN), ...discs(6).slice(2)]), 3, 2, 6);
  assert.deepEqual(sizes(cuts).slice(0, 2), ['94x82', '94x82'], 'also along a whole side');
});

test('a cut follows the outline between two items, not the thinnest place', () => {
  // A bag: its broad handle touches the red disc, two thin straps hold the handle.
  const bag = [box(20, 94, 80, 106, GOLD), box(20, 106, 23, 135, GOLD), box(77, 106, 80, 135, GOLD), box(14, 135, 86, 190, GOLD)];
  const strapped = takeApart(sheet([disc(50, 52, 46, RED), ...discs(3).slice(1), ...bag, ...discs(6).slice(4)]), 3, 2, 6);
  holds(strapped.cuts[0], RED, 0.98);
  holds(strapped.cuts[3], GOLD, 0.98);
  // Two items that share a slanted side.
  const inside = (x: number, y: number) => y >= 10 && y < 90 && x >= 8 && x < 192;
  const isLeft = (x: number, y: number) => x < 76 + (y - 10) * 0.6;
  const left: Shape = { colour: RED, alpha: 1, cover: (x, y) => (inside(x, y) && isLeft(x, y) ? 1 : 0) };
  const right: Shape = { colour: GREEN, alpha: 1, cover: (x, y) => (inside(x, y) && !isLeft(x, y) ? 1 : 0) };
  const { cuts } = takeApart(sheet([left, right, ...discs(6).slice(2)]), 3, 2, 6);
  holds(cuts[0], RED, 0.98);
  holds(cuts[1], GREEN, 0.98);
});

test('one long item that leans into an empty cell stays whole', () => {
  for (const right of [120, 133]) {
    const { cuts, doubts } = takeApart(sheet([box(10, 40, right, 58, RED), ...discs(6).slice(2)]), 3, 2, 6);
    assert.equal(cuts[0]!.width, right - 10 + 2);
    assert.equal(cuts[1], null);
    assert.deepEqual(doubts, ['other count']);
  }
});

test('an item grown into the middle of a full cell is marked', () => {
  const { doubts } = takeApart(sheet([disc(50, 50, 34, RED), box(80, 48, 142, 54, RED), disc(172, 24, 18, GREEN), ...discs(6).slice(2)]), 3, 2, 6);
  assert.deepEqual(doubts, ['touching']);
});

test('an item over the border is marked and still gets its empty pixel', () => {
  const { cuts, doubts } = takeApart(sheet([box(0, 20, 60, 70, RED), ...discs(6).slice(1)]), 3, 2, 6);
  assert.deepEqual(sizes(cuts)[0], '62x52');
  assert.deepEqual(pixel(cuts[0]!, 0, 10), [0, 0, 0, 0]);
  assert.deepEqual(doubts, ['at border']);
});

test('haze, dirt and faint smudges vanish, an almost empty picture gives nothing', () => {
  const dirt = [box(20, 20, 22, 22, BROWN), box(140, 60, 142, 61, RED), box(280, 180, 281, 184, RED), glow(150, 150, 30, BROWN, 0.1)];
  const clean = takeApart(sheet(discs(6)), 3, 2, 6);
  const dirty = takeApart(sheet([...discs(6), box(5, 5, 7, 7, BROWN), box(97, 97, 99, 98, RED)]), 3, 2, 6);
  assert.deepEqual(dirty, clean);
  assert.deepEqual(takeApart(sheet(dirt), 3, 2, 6), { cuts: Array(6).fill(null), transparent: true, doubts: ['other count'] });
  assert.deepEqual(takeApart(sheet([]), 1, 1, 1).cuts, [null]);
});

test('a picture smaller than its grid ends too', () => {
  assert.equal(takeApart(draw(2, 2, [box(0, 0, 2, 2, RED, 0.9)]), 3, 2, 6).cuts.length, 6);
  assert.equal(takeApart(draw(1, 1, []), 3, 2, 6).cuts.length, 6);
});

test('shadows that meet do not join two items', () => {
  const shadows = [glow(50, 80, 60, BROWN, 0.12), glow(150, 80, 60, BROWN, 0.12)];
  const { cuts, doubts } = takeApart(sheet([...shadows, ...discs(6)]), 3, 2, 6);
  assert.ok(cuts[0]!.width > 72 && cuts[0]!.width < 110, 'the shadow belongs to its item');
  assert.deepEqual(doubts, []);
});

test('a plain background is removed, a closed gap keeps its filling', () => {
  const white: Colour = [255, 255, 255];
  const { cuts, transparent, doubts } = takeApart(draw(W, H, [ring(50, 50, 30, 8, RED), ...discs(6).slice(1)], white), 3, 2, 6);
  assert.deepEqual([transparent, doubts], [false, ['not transparent']]);
  assert.deepEqual(sizes(cuts).slice(1), Array(5).fill('71x71'));
  const [gap, corner] = [pixel(cuts[0]!, 35, 35), pixel(cuts[0]!, 1, 1)];
  assert.deepEqual([gap, corner[3]], [[255, 255, 255, 255], 0]);
  for (const cut of cuts.slice(1)) assert.equal(share(cut!, white), 0, 'no white rim');
});

test('without a plain background the picture stays whole', () => {
  const picture = draw(W, H, discs(6), [90, 120, 90]);
  for (let i = 0; i < picture.data.length; i += 4) picture.data[i] = (i >> 2) % W;
  const { cuts, transparent, doubts } = takeApart(picture, 3, 2, 6);
  assert.deepEqual(cuts, [picture, null, null, null, null, null]);
  assert.equal(transparent, false);
  assert.ok(doubts.includes('not transparent'));
});
