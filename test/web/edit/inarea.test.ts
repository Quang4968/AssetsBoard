import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lightOf } from '../../../src/web/edit/colour.ts';
import { look } from '../../../src/web/edit/flood.ts';
import { cleared, recoloured, takenOut } from '../../../src/web/edit/inarea.ts';
import type { Mask } from '../../../src/web/edit/look.ts';
import { changed, grown, joined, maskOf, within } from '../../../src/web/edit/mask.ts';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { BLUE, box, BROWN, disc, draw, GOLD, mass, pixel, RED, type Colour } from '../image/draw.ts';

/** Around a box, as the lasso does it. */
const lasso = (picture: Pixels, left: number, top: number, right: number, bottom: number): Mask =>
  within([{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }], picture);
const wand = (picture: Pixels, x: number, y: number): Mask => look(picture, [{ x, y, way: 'new' }], null, { tolerance: 26, isNear: true });
const isLike = (now: number[], [red, green, blue]: Colour, most = 30) => Math.max(Math.abs(now[0]! - red), Math.abs(now[1]! - green), Math.abs(now[2]! - blue)) <= most;
const lightAt = (picture: Pixels, x: number, y: number) => lightOf(...pixel(picture, x, y).slice(0, 3) as [number, number, number]);
/** A blue disc with a fold, stitches and a soft edge, on brown fur. */
const FUR = box(0, 0, 80, 80, BROWN);
const bow = draw(80, 80, [FUR, disc(40, 40, 25, BLUE), box(30, 45, 50, 49, [20, 40, 170]), box(31, 25, 39, 32, GOLD), box(44, 25, 52, 32, GOLD)]);
const MINT: Colour = [120, 220, 180];

test('a plain part gets just the new colour, its folds stay darker and its lights lighter', () => {
  const picture = draw(60, 20, [box(0, 0, 60, 20, BLUE), box(20, 0, 30, 20, [20, 40, 170]), box(40, 0, 50, 20, [80, 100, 230])]);
  const made = recoloured(picture, lasso(picture, 0, 0, 60, 20), RED)!;
  assert.ok(isLike(pixel(made, 5, 10), RED, 2), `${pixel(made, 5, 10)}`);
  const by = (x: number) => Math.round(lightAt(made, x, 10) - lightAt(made, 5, 10));
  assert.deepEqual([Math.abs(by(25) + 30) <= 2, Math.abs(by(45) - 30) <= 2], [true, true], `${by(25)} ${by(45)}`);
});

test('only the part changes, a pixel at its edge by as much as it belongs to it, and how see-through it is stays', () => {
  const picture = draw(40, 20, [box(0, 0, 30, 20, BLUE), box(0, 10, 30, 20, BLUE, 0.5)]);
  picture.data.set([...BLUE, 90], (12 * 40 + 5) * 4);
  const made = recoloured(picture, lasso(picture, 0, 0, 10.5, 20), RED)!;
  assert.deepEqual(pixel(made, 11, 5), pixel(picture, 11, 5));
  assert.ok(isLike(pixel(made, 10, 5), BLUE.map((part, c) => (part + RED[c]!) / 2) as unknown as Colour, 2), `${pixel(made, 10, 5)}`);
  assert.deepEqual([pixel(made, 5, 12)[3], pixel(made, 5, 5)[3], pixel(made, 35, 5)], [90, 255, [0, 0, 0, 0]]);
});

test('what the wand chose changes its colour up to the rim, the stitches stay as they are', () => {
  const found = wand(bow, 40, 40);
  // Also when a bit of the fur was added with the lasso after that.
  for (const part of [found, changed(found, (mask) => joined(mask, lasso(bow, 0, 0, 10, 10), 'more'), true)]) {
    const made = recoloured(bow, part, MINT)!;
    for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) {
      const [red, green, blue] = pixel(made, x, y) as [number, number, number];
      assert.ok(blue - Math.max(red, green) < 45, `still blue at ${x}, ${y}: ${red} ${green} ${blue}`);
    }
    assert.ok(isLike(pixel(made, 35, 28), GOLD, 4) && isLike(pixel(made, 48, 28), GOLD, 4));
    assert.deepEqual(pixel(made, 40, 12), pixel(bow, 40, 12));
  }
});

test('an edge that somebody has moved by hand is kept to exactly', () => {
  const part = changed(wand(bow, 40, 40), grown);
  const made = recoloured(bow, part, MINT)!;
  part.data.forEach((share, i) => { if (!share) assert.deepEqual(pixel(made, i % 80, Math.floor(i / 80)), pixel(bow, i % 80, Math.floor(i / 80))); });
});

test('nothing stays behind of what the wand chose: no stitches, no thin line around it', () => {
  const made = cleared(bow, wand(bow, 40, 40))!;
  for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) {
    const far = Math.hypot(x - 40, y - 40);
    const now = pixel(made, x, y);
    if (far < 24.5) assert.deepEqual(now, [0, 0, 0, 0], `${x}, ${y}`);
    else if (now[3]! > 40) assert.ok(isLike(now, BROWN, 12), `${x}, ${y} is ${now}`);
    if (far > 29) assert.deepEqual(now, pixel(bow, x, y));
  }
});

test('nothing stays behind either where it stood free, with a soft edge against nothing', () => {
  const free = draw(80, 80, [disc(40, 40, 25.5, BLUE)]);
  assert.equal(mass(cleared(free, wand(free, 40, 40))!), 0);
});

test('a line drawn by hand clears just what lies in it, with a soft edge, and leaves the hole that was made in it', () => {
  const made = cleared(bow, joined(lasso(bow, 20, 20, 60.5, 60), lasso(bow, 30, 24, 54, 34), 'less'))!;
  assert.deepEqual([pixel(made, 22, 40), pixel(made, 60, 40)[3], pixel(made, 61, 40)], [[0, 0, 0, 0], 127, pixel(bow, 61, 40)]);
  assert.deepEqual([pixel(made, 36, 28), pixel(made, 42, 26)], [pixel(bow, 36, 28), pixel(bow, 42, 26)]);
});

test('taken out it is no larger than it is, with its stitches and a soft edge', () => {
  const part = takenOut(bow, wand(bow, 40, 40))!;
  // 51 px across, one of its rim lost at most, one of air on every side.
  for (const long of [part.width, part.height]) assert.ok(long >= 51 && long <= 55, `${long}`);
  const middle = (part.width - 1) / 2;
  assert.ok(isLike(pixel(part, middle - 5, middle - 12), GOLD, 4) && isLike(pixel(part, middle, middle), BLUE, 4));
  assert.equal(pixel(part, 0, 0)[3], 0);
  let soft = 0;
  for (let i = 3; i < part.data.length; i += 4) if (part.data[i]! > 20 && part.data[i]! < 235) soft++;
  assert.ok(soft > 80, `${soft} soft pixels`);
});

test('all of the picture and a line of one px can be taken out too', () => {
  const whole = takenOut(bow, maskOf(bow, 255))!;
  assert.deepEqual([whole.width, whole.height, pixel(whole, 41, 41)], [82, 82, pixel(bow, 40, 40)]);
  const thin = takenOut(bow, lasso(bow, 0, 40, 80, 41))!;
  assert.deepEqual([thin.height, thin.width >= 80], [3, true]);
});

test('where there is nothing, nothing is done', () => {
  const picture = draw(40, 20, [box(0, 0, 20, 20, RED)]);
  const area = lasso(picture, 25, 5, 35, 15);
  assert.deepEqual([recoloured(picture, area, BLUE), cleared(picture, area), takenOut(picture, area)], [null, null, null]);
});

test('the picture on the table is never changed itself', () => {
  const was = bow.data.slice();
  const area = wand(bow, 40, 40);
  for (const made of [recoloured(bow, area, RED), cleared(bow, area), takenOut(bow, area)]) assert.notEqual(made!.data, bow.data);
  assert.deepEqual(bow.data, was);
});
