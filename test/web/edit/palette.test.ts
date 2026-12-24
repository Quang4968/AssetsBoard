import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hexOf } from '../../../src/web/edit/colour.ts';
import { coloursOf, farthest, nameOf, palette } from '../../../src/web/edit/palette.ts';
import { blank } from '../../../src/web/image/pixels.ts';
import { BLUE, box, BROWN, disc, draw, GOLD, GREEN, PINK, RED, withHaze, type Colour } from '../image/draw.ts';

const of = (...parts: Parameters<typeof draw>) => palette(coloursOf(draw(...parts)));

test('the colours of a picture stand with the most used first, and empty ground is none', () => {
  assert.deepEqual(of(300, 200, [box(10, 10, 210, 190, BROWN), box(20, 20, 120, 100, GOLD), box(130, 20, 180, 60, BLUE)]), [BROWN, GOLD, BLUE].map(hexOf));
  assert.deepEqual(palette(coloursOf(blank(50, 50))), []);
  assert.deepEqual(palette(coloursOf(withHaze(draw(300, 200, [box(10, 10, 60, 60, BLUE)])))), [hexOf(BLUE)], 'nor is the dirt on it');
});

test('light and shade of one colour are one, and count together', () => {
  const shades = Array.from({ length: 12 }, (_, n) => box(n * 10, 0, n * 10 + 10, 100, [150 + n * 2, 90 + n, 60 + n]));
  const colours = of(200, 100, [...shades, box(120, 0, 180, 100, BLUE)]);
  assert.equal(colours.length, 2);
  assert.equal(colours[1], hexOf(BLUE), 'no shade alone has as much as the blue, all of them have more');
});

test('there are nine at most, and specks and soft edges are none of them', () => {
  const many: Colour[] = [RED, GREEN, BLUE, GOLD, PINK, BROWN, [0, 0, 0], [255, 255, 255], [0, 255, 255], [255, 0, 255], [255, 255, 0]];
  assert.equal(of(220, 20, many.map((colour, n) => box(n * 20, 0, n * 20 + 20, 20, colour))).length, 9);
  assert.deepEqual(of(400, 400, [disc(200, 200, 180, RED), box(200, 200, 205, 205, GREEN)]), [hexOf(RED)]);
});

test('a large picture has no more say than a small one', () => {
  const large = coloursOf(draw(900, 900, [box(0, 0, 900, 600, RED), box(0, 600, 900, 900, GREEN)]));
  assert.deepEqual(palette(large, coloursOf(draw(60, 60, [], BLUE))), [BLUE, RED, GREEN].map(hexOf));
});

test('the colour in hand is the one that differs most from the main colour', () => {
  assert.equal(farthest(['#c4794a', '#e7a976', '#352c38', '#9a5735']), '#352c38');
  assert.equal(farthest(['#c4794a']), '#c4794a');
  assert.equal(farthest([]), undefined);
});

test('a colour has the name a person would give it', () => {
  const names: Record<string, string> = {
    '#ffffff': 'trắng', '#000000': 'đen', '#808080': 'xám', '#2b2b2b': 'xám đậm', '#f3dcb4': 'kem', '#8a4b2a': 'nâu', '#693519': 'nâu đậm', '#c9573c': 'đỏ', '#ff0000': 'đỏ',
    '#ffc0cb': 'hồng nhạt', '#f0a02c': 'cam', '#ffff00': 'vàng', '#566919': 'xanh rêu', '#28a03c': 'xanh lá', '#00ffff': 'xanh ngọc', '#33406e': 'xanh dương đậm', '#5a2a82': 'tím đậm',
  };
  assert.deepEqual(Object.fromEntries(Object.keys(names).map((hex) => [hex, nameOf(hex)])), names);
});
