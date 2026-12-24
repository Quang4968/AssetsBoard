/** What each tool makes of the pixels under its brush, above all of those that can be seen through. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pixels } from '../../../src/shared/types.ts';
import { lightOf } from '../../../src/web/edit/colour.ts';
import { colourInk, eraseInk, restoreInk, stampInk, tintInk, type Ink } from '../../../src/web/edit/ink.ts';
import type { Mask } from '../../../src/web/edit/look.ts';
import { startStroke } from '../../../src/web/edit/stroke.ts';
import { colourAt, usualLight } from '../../../src/web/edit/under.ts';
import { BLUE, box, disc, draw, glow, GOLD, GREEN, pixel, RED, type Colour } from '../image/draw.ts';

/** One straight stroke from left to right through the middle of the picture. */
function across(before: Pixels, ink: Ink, { size = 30, hard = 0, strength = 100 } = {}): Pixels {
  const stroke = startStroke(before, { size, hard, strength }, ink, null);
  stroke.to({ x: size / 2, y: before.height / 2 });
  stroke.to({ x: before.width - size / 2, y: before.height / 2 });
  stroke.paint();
  return stroke.picture;
}
/** What a person sees of a pixel that lies on a ground of this colour. */
const seen = ([red, green, blue, alpha]: number[], ground: Colour) =>
  [red!, green!, blue!].map((part, c) => (part * alpha! + ground[c]! * (255 - alpha!)) / 255);
function each({ width, height }: Pixels, look: (x: number, y: number) => void): void {
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) look(x, y);
}
/** Nothing, a soft glow, and something solid. */
const thing = () => draw(90, 60, [glow(30, 30, 24, BLUE, 0.9), box(60, 0, 90, 60, GREEN)]);

test('a colour laid on nothing is that colour up to its softest edge, neither darker nor lighter', () => {
  const after = across(draw(90, 60, []), colourInk(GOLD, false));
  let soft = 0;
  each(after, (x, y) => {
    const [red, green, blue, alpha] = pixel(after, x, y);
    if (!alpha) assert.deepEqual([red, green, blue], [0, 0, 0], 'what cannot be seen stays as it was');
    else assert.deepEqual([red, green, blue], GOLD, `${x}, ${y} with alpha ${alpha}`);
    if (alpha && alpha < 255) soft++;
  });
  assert.ok(soft > 500);
});

test('on every ground it looks as if the paint lay over the picture, also where that is see-through', () => {
  const before = thing();
  const [after, cover] = [across(before, colourInk(RED, false), { strength: 70 }), across(draw(90, 60, []), colourInk(RED, false), { strength: 70 })];
  each(after, (x, y) => {
    const share = pixel(cover, x, y)[3]! / 255;
    for (const ground of [[0, 0, 0], [255, 255, 255], [40, 200, 90]] as Colour[]) {
      const [was, now] = [seen(pixel(before, x, y), ground), seen(pixel(after, x, y), ground)];
      now.forEach((part, c) => assert.ok(Math.abs(part - (was[c]! + (RED[c]! - was[c]!) * share)) < 1.6, `${x}, ${y} on ${ground}: ${now}`));
    }
  });
});

test('locked, nothing gets less or more see-through and nothing new appears', () => {
  const before = thing();
  for (const ink of [colourInk(RED, true), tintInk(RED, 120), stampInk(35, 0, before, true)]) {
    const after = across(before, ink);
    let changed = 0;
    each(after, (x, y) => {
      const [was, now] = [pixel(before, x, y), pixel(after, x, y)];
      assert.equal(now[3], was[3]);
      if (!was[3]) assert.deepEqual(now, was);
      if (String(now) !== String(was)) changed++;
    });
    assert.ok(changed > 300, `${changed} px`);
  }
  assert.deepEqual(pixel(across(before, colourInk(RED, true), { hard: 100 }), 30, 30), [...RED, pixel(before, 30, 30)[3]]);
});

test('only the colour changes: a fold stays darker and a shine lighter', () => {
  const cloth = draw(90, 60, [box(30, 0, 40, 60, [70, 60, 50]), box(60, 0, 70, 60, [240, 230, 220])], [150, 130, 110]);
  const after = across(cloth, tintInk([40, 70, 160], usualLight(cloth, null, { x: 15, y: 30 }, 10)), { hard: 100 });
  const [plain, fold, shine] = [15, 35, 65].map((x) => pixel(after, x, 30));
  assert.deepEqual(plain, [40, 70, 160, 255], 'the usual ground gets the colour itself');
  const lights = [fold, plain, shine].map((one) => lightOf(one![0]!, one![1]!, one![2]!));
  assert.ok(lights[0]! < lights[1]! - 30 && lights[1]! < lights[2]! - 30, `${lights}`);
  assert.ok(fold![2]! > fold![0]! && shine![2]! > shine![0]!, 'both are blue now');
});

test('the stamp copies whole pixels, and from the picture as it was: never from its own stroke', () => {
  const before = draw(90, 60, [], [128, 128, 128]);
  before.data.forEach((_, i) => { if (i % 4 < 3) before.data[i] = (i * 7919) % 251; });
  const after = across(before, stampInk(7, 3, before, true), { hard: 100 });
  for (let y = 18; y < 42; y++) for (let x = 20; x < 70; x++) assert.deepEqual(pixel(after, x, y), pixel(before, x - 7, y - 3), `${x}, ${y}`);
  assert.deepEqual(pixel(after, 3, 30), pixel(before, 3, 30), 'there is nothing to the left of the picture');
  // Between the glow and the box nothing is. Not locked, the glow comes there as see-through as it is.
  const open = across(thing(), stampInk(35, 0, thing(), false), { hard: 100 });
  assert.ok(pixel(thing(), 22, 28)[3]! > 100 && !pixel(thing(), 57, 28)[3]);
  assert.deepEqual(pixel(open, 57, 28), pixel(thing(), 22, 28));
});

test('the eraser makes see-through and leaves the colour of its soft edge alone', () => {
  const after = across(draw(90, 60, [], RED), eraseInk, { strength: 60 });
  assert.equal(pixel(after, 45, 30)[3], 102);
  each(after, (x, y) => assert.deepEqual(pixel(after, x, y).slice(0, 3), RED));
  assert.equal(pixel(across(thing(), eraseInk, { hard: 100 }), 80, 30)[3], 0);
});

test('bringing back gives the pixels of the other picture whole, and clean edges on the way there', () => {
  const [source, now] = [thing(), draw(90, 60, [disc(45, 30, 28, RED)])];
  const after = across(now, restoreInk(source), { hard: 100 });
  for (let y = 18; y < 42; y++) for (let x = 15; x < 75; x++) assert.deepEqual(pixel(after, x, y), pixel(source, x, y), `${x}, ${y}`);
  assert.deepEqual(across(source, restoreInk(source)).data, source.data, 'the same picture stays the same');
  const back = across(across(source, eraseInk, { hard: 100 }), restoreInk(source), { size: 24 });
  each(back, (x, y) => { if (x >= 62 && pixel(back, x, y)[3]) assert.deepEqual(pixel(back, x, y).slice(0, 3), GREEN); });
});

test('a colour is taken from the pixels around the pointer that can be seen', () => {
  const picture = draw(20, 20, [box(5, 5, 15, 15, GOLD), box(10, 5, 15, 15, BLUE)]);
  assert.deepEqual(colourAt(picture, { x: 7.4, y: 8 }), GOLD);
  assert.deepEqual(colourAt(picture, { x: 5.2, y: 5.2 }), GOLD, 'at the corner nothing is mixed in from outside');
  assert.deepEqual(colourAt(picture, { x: 9.5, y: 8 }), GOLD.map((part, c) => (part * 2 + BLUE[c]!) / 3));
  assert.equal(colourAt(picture, { x: 1, y: 1 }), null);
  assert.equal(colourAt(picture, { x: -3, y: 8 }), null);
  assert.equal(colourAt(draw(9, 9, [box(0, 0, 9, 9, RED, 0.02)]), { x: 4, y: 4 }), null, 'haze is no colour');
});

test('how light the ground is, the pixels under the brush say, inside of the chosen part', () => {
  const picture = draw(80, 40, [box(20, 0, 40, 40, [100, 100, 100]), box(40, 0, 60, 40, [200, 200, 200])]);
  const near = (value: number, wanted: number) => assert.ok(Math.abs(value - wanted) < 1e-6, `${value}, not ${wanted}`);
  near(usualLight(picture, null, { x: 30, y: 20 }, 8), 100);
  near(usualLight(picture, null, { x: 40, y: 20 }, 8), 150);
  near(usualLight(picture, null, { x: 2, y: 20 }, 5), 100);
  const right: Mask = { data: new Uint8ClampedArray(3200).map((_, n) => (n % 80 >= 40 ? 255 : 0)), width: 80, height: 40 };
  near(usualLight(picture, right, { x: 40, y: 20 }, 8), 200);
  near(usualLight(draw(8, 8, []), null, { x: 4, y: 4 }, 5), 128);
});
