import assert from 'node:assert/strict';
import { test } from 'node:test';
import { removePlain } from '../../../src/web/image/background.ts';
import type { Colour } from './draw.ts';
import { BLUE, box, BROWN, disc, draw, mass, pixel, RED } from './draw.ts';

const WHITE: Colour = [255, 255, 255];

test('laid back on its background the picture looks as before', () => {
  for (const back of [WHITE, [236, 232, 224], [30, 60, 30]] as Colour[]) {
    const picture = draw(120, 100, [disc(50, 50, 30, RED), disc(80, 50, 20, BLUE), box(20, 20, 24, 80, BROWN)], back);
    const clear = removePlain(picture)!;
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 120; x++) {
        const [was, now] = [pixel(picture, x, y), pixel(clear, x, y)];
        const laid = back.map((value, c) => (now[c]! * now[3]! + value * (255 - now[3]!)) / 255);
        assert.ok(laid.every((value, c) => Math.abs(value - was[c]!) < 14), `pixel ${x}, ${y}: ${was} became ${now}`);
      }
    }
  }
});

test('the rim is soft and has the colour of the item, not of the background', () => {
  const clear = removePlain(draw(100, 100, [disc(50.3, 49.6, 30, RED)], WHITE))!;
  let soft = 0;
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 100; x++) {
      const [red, green, blue, alpha] = pixel(clear, x, y) as [number, number, number, number];
      if (alpha > 20 && alpha < 235) soft++;
      const off = Math.max(Math.abs(red - RED[0]), Math.abs(green - RED[1]), Math.abs(blue - RED[2]));
      if (alpha > 20) assert.ok(off < 40, `pixel ${x}, ${y}: ${red} ${green} ${blue} ${alpha}`);
    }
  }
  assert.ok(soft > 60, `${soft} soft pixels`);
  assert.ok(Math.abs(mass(clear) - Math.PI * 30 ** 2) < 60);
});

test('noise of a JPG goes with the background, a thin dark line stays', () => {
  const picture = draw(100, 100, [disc(50, 50, 25, RED), box(5, 10, 6, 90, BROWN)], WHITE);
  for (const [x, y] of [[50, 20], [22, 30], [80, 70]]) picture.data.set([236, 232, 240, 255], (y! * 100 + x!) * 4);
  const clear = removePlain(picture)!;
  assert.deepEqual([pixel(clear, 50, 20)[3], pixel(clear, 22, 30)[3], pixel(clear, 80, 70)[3]], [0, 0, 0]);
  assert.deepEqual(pixel(clear, 5, 50), [...BROWN, 255]);
});

test('a white item with an outline stays white', () => {
  const clear = removePlain(draw(100, 100, [disc(50, 50, 30, BROWN), disc(50, 50, 27, WHITE)], WHITE))!;
  assert.deepEqual(pixel(clear, 50, 50), [255, 255, 255, 255]);
  assert.equal(pixel(clear, 5, 5)[3], 0);
});

test('a border with items across it is still plain, one of many colours is not', () => {
  assert.ok(removePlain(draw(100, 100, [box(0, 20, 60, 60, RED)], WHITE)));
  assert.equal(removePlain(draw(100, 100, [box(0, 0, 60, 60, RED)], WHITE)), null);
  assert.equal(removePlain(draw(100, 100, [box(0, 0, 100, 50, [140, 140, 140])], WHITE)), null);
});
