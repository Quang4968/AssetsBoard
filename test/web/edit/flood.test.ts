import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isNothing, look } from '../../../src/web/edit/flood.ts';
import type { Mask, Seed, Way } from '../../../src/web/edit/look.ts';
import { bodyOf, changed, grown, joined, maskOf, within } from '../../../src/web/edit/mask.ts';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { BLUE, box, BROWN, disc, draw, GOLD, RED, ring, type Colour } from '../image/draw.ts';
import { quickest } from '../../speed.ts';

const put = (x: number, y: number, way: Way = 'new'): Seed => ({ x: x + 0.5, y: y + 0.5, way });
const NEAR = { tolerance: 26, isNear: true };
const find = (picture: Pixels, ...seeds: Seed[]) => look(picture, seeds, null, NEAR);
const at = ({ data, width }: Mask, x: number, y: number) => data[y * width + x]!;
const area = ({ data }: Mask) => data.reduce((sum, share) => sum + share, 0) / 255;
const shade = ([red, green, blue]: Colour, by: number): Colour => [red + by, green + by, blue + by];

test('folds and shadows of one cloth belong to it, a thing of another colour that is as light does not', () => {
  const cloth = Array.from({ length: 10 }, (_, n) => box(n * 6, 0, n * 6 + 6, 40, shade(BLUE, [0, -45, 30, -20, 50][n % 5]!)));
  // As light as the cloth is where the wand is put on.
  const mask = find(draw(100, 40, [...cloth, box(60, 0, 100, 40, [121, 71, 60])]), put(1, 20));
  assert.deepEqual([3, 10, 15, 27, 57].map((x) => at(mask, x, 20)), Array(5).fill(255));
  assert.deepEqual([62, 80, 99].map((x) => at(mask, x, 20)), [0, 0, 0]);
});

test('only what hangs together, or the same colour everywhere', () => {
  const picture = draw(100, 50, [disc(25, 25, 15, RED), disc(75, 25, 15, RED), box(48, 0, 52, 50, GOLD)]);
  const [near, all] = [true, false].map((isNear) => look(picture, [put(25, 25)], null, { tolerance: 26, isNear }));
  assert.deepEqual([at(near!, 25, 25), at(near!, 75, 25)], [255, 0]);
  assert.deepEqual([at(all!, 25, 25), at(all!, 75, 25), at(all!, 50, 25)], [255, 255, 0]);
});

test('more tolerance takes in more and never lets go of anything', () => {
  const picture = draw(64, 20, Array.from({ length: 32 }, (_, n) => box(n * 2, 0, n * 2 + 2, 20, [40 + n * 5, 60 + n * 2, 150 - n * 3])));
  const found = [2, 10, 26, 50, 90].map((tolerance) => look(picture, [put(1, 10)], null, { tolerance, isNear: true }));
  for (const [n, mask] of found.slice(1).entries()) assert.ok(mask.data.every((share, i) => share >= found[n]!.data[i]!) && area(mask) > area(found[n]!), `step ${n}`);
});

test('single spots and the ends of cracks are closed, a button stays out', () => {
  const spots = [box(10, 10, 11, 11, GOLD), box(30, 10, 32, 11, GOLD), box(0, 0, 1, 1, GOLD), box(20, 0, 21, 1, GOLD)];
  const picture = draw(60, 60, [box(0, 0, 60, 60, BLUE), ...spots, disc(40, 40, 6, GOLD)]);
  const mask = find(picture, put(5, 30));
  assert.deepEqual([at(mask, 10, 10), at(mask, 30, 10), at(mask, 31, 10), at(mask, 0, 0), at(mask, 20, 0)], Array(5).fill(255));
  assert.equal(at(mask, 40, 40), 0);
});

test('it goes up to the border of the picture, also when all of it is one colour', () => {
  assert.equal(area(find(draw(40, 30, [box(0, 0, 40, 30, RED)]), put(20, 15))), 1200);
  const mask = find(draw(40, 30, [box(0, 0, 40, 30, RED), box(20, 0, 40, 30, BLUE)]), put(39, 29));
  assert.deepEqual([at(mask, 39, 0), at(mask, 39, 29), at(mask, 25, 0), at(mask, 10, 0)], [255, 255, 255, 0]);
});

test('a line of one px is found from end to end, its edge fades beside it', () => {
  for (const [picture, seed] of [[draw(50, 9, [box(0, 4, 50, 5, RED)]), put(3, 4)], [draw(9, 50, [box(4, 0, 5, 50, RED)]), put(4, 47)]] as [Pixels, Seed][]) {
    const mask = find(picture, seed);
    assert.ok(Math.abs(area(mask) - 50) < 1, `${area(mask)}`);
    assert.deepEqual([at(mask, 4, 4), ...(picture.width > 9 ? [at(mask, 49, 4), at(mask, 25, 3)] : [at(mask, 4, 0), at(mask, 3, 25)])], [128, 128, 64]);
  }
});

test('nothing is found where there is nothing', () => {
  const picture = draw(20, 20, [box(5, 5, 15, 15, RED), box(16, 16, 18, 18, RED, 0.08)]);
  assert.deepEqual([[10, 10], [2, 2], [17, 17], [-1, 5], [20, 5], [5, 20]].map(([x, y]) => isNothing(picture, { x: x!, y: y! })), [false, true, true, true, true, true]);
  assert.equal(at(find(picture, put(10, 10)), 17, 17), 0);
});

test('two places side by side leave no seam between them', () => {
  const picture = draw(40, 20, [box(0, 0, 20, 20, BLUE), box(20, 0, 40, 20, RED)]);
  assert.equal(area(find(picture, put(5, 10), put(30, 10, 'more'))), 800);
});

test('places add, take away and keep what is in both, on top of what was there before', () => {
  const picture = draw(60, 20, [box(0, 0, 20, 20, BLUE), box(20, 0, 40, 20, RED), box(40, 0, 60, 20, GOLD)]);
  const middles = (mask: Mask) => [10, 30, 50].map((x) => at(mask, x, 10));
  assert.deepEqual(middles(find(picture, put(10, 10), put(30, 10, 'more'), put(10, 10, 'less'))), [0, 255, 0]);
  const before = within([{ x: 5.5, y: 0 }, { x: 45, y: 0 }, { x: 45, y: 20 }, { x: 5.5, y: 20 }], picture);
  assert.deepEqual(middles(look(picture, [put(30, 10, 'less')], before, NEAR)), [255, 0, 0]);
  assert.deepEqual(middles(look(picture, [put(30, 10, 'both')], before, NEAR)), [0, 255, 0]);
  const more = look(picture, [put(50, 10, 'more')], before, NEAR);
  assert.deepEqual(middles(more), [255, 255, 255]);
  assert.deepEqual([4, 5, 6].map((x) => at(more, x, 10)), [0, 128, 255], 'the edge from before is as it was');
});

const STITCHES = [box(12, 11, 20, 15, GOLD), box(24, 11, 32, 15, GOLD), disc(20, 28, 4, GOLD)];
const cloth = draw(50, 50, [box(5, 5, 45, 45, BLUE), ...STITCHES]);

test('what the wand missed inside of it still belongs to the body of an area', () => {
  const mask = find(cloth, put(8, 8));
  assert.deepEqual([at(mask, 16, 13), at(mask, 20, 28)], [0, 0]);
  assert.ok(Math.abs(area(bodyOf(mask)) - 1600) < 1, `${area(bodyOf(mask))}`);
  const larger = changed(mask, grown);
  assert.deepEqual([at(larger, 20, 28), at(bodyOf(larger), 20, 28), at(bodyOf(larger), 4, 20)], [0, 255, 191], 'also after the area was changed');
  const all = maskOf(cloth, 255);
  assert.equal(bodyOf(all), all, 'an area by hand is its own body');
});

test('what lies in a thing goes along with it: stitches, a stripe, the hub of a wheel, a brighter side', () => {
  const pocket = draw(40, 40, [box(0, 0, 40, 40, GOLD), box(4, 4, 36, 36, BLUE), box(8, 8, 32, 32, BROWN), box(10, 10, 30, 30, BLUE), box(8, 19, 10, 21, BLUE)]);
  const body = bodyOf(find(pocket, put(20, 20)));
  assert.deepEqual([[20, 8], [9, 28], [31, 15], [20, 1]].map(([x, y]) => at(body, x!, y!)), [255, 255, 255, 0]);
  const car = draw(60, 40, [box(5, 5, 55, 35, RED), box(8, 18, 52, 24, GOLD)]);
  assert.equal(at(bodyOf(find(car, put(10, 10))), 30, 21), 255);
  const wheel = bodyOf(find(draw(60, 60, [disc(30, 30, 25, BROWN), disc(30, 30, 12, GOLD), disc(30, 12, 3, RED)]), put(12, 30)));
  assert.deepEqual([[12, 30], [30, 30], [30, 12], [2, 2]].map(([x, y]) => at(wheel, x!, y!)), [255, 255, 255, 0]);
  const cushion = draw(60, 40, [box(5, 5, 55, 35, [200, 120, 40]), box(14, 9, 50, 31, [250, 178, 96])]);
  assert.equal(at(bodyOf(find(cushion, put(8, 8))), 30, 20), 255);
});

test('what lies in an outline or a frame is a thing of its own, only specks go along', () => {
  const loop = bodyOf(find(draw(110, 110, [disc(55, 55, 48, RED), ring(55, 55, 46, 8, BROWN), disc(55, 9, 2.6, GOLD)]), put(9, 55)));
  assert.deepEqual([at(loop, 9, 55), at(loop, 55, 55), at(loop, 55, 9)], [255, 0, 255]);
  // However much is chosen elsewhere.
  const two = draw(240, 80, [disc(40, 40, 26, RED), ring(40, 40, 25, 4, BROWN), box(90, 10, 230, 70, BLUE)]);
  assert.equal(at(bodyOf(find(two, put(15, 40), put(150, 40, 'more'))), 40, 40), 0);
  // Several things in one frame are counted together, or the smaller ones would go and the larger ones stay.
  const shelf = bodyOf(find(draw(60, 40, [box(4, 4, 56, 36, BROWN), ...[0, 1, 2, 3].map((n) => box(6 + n * 12.5, 6, 17 + n * 12.5, 34, n % 2 ? RED : GOLD))]), put(5, 5)));
  assert.deepEqual([11, 24, 36, 49].map((x) => at(shelf, x, 20)), [0, 0, 0, 0]);
  // There may be nothing in it but a glint at its inner edge.
  const bare = bodyOf(find(draw(60, 60, [ring(30, 30, 22, 8, BROWN), disc(30, 14, 2, RED)]), put(8, 30)));
  assert.deepEqual([at(bare, 8, 30), at(bare, 30, 14)], [255, 255]);
});

test('the ground around a thing does not take the thing along', () => {
  const picture = draw(50, 50, [box(0, 0, 50, 50, GOLD), disc(25, 25, 15, BLUE), disc(25, 25, 3, RED)]);
  const ground = bodyOf(find(picture, put(2, 2)));
  assert.deepEqual([at(ground, 2, 2), at(ground, 25, 12), at(ground, 25, 25)], [255, 0, 0]);
  // However small it is beside the ground.
  assert.equal(at(bodyOf(find(draw(100, 100, [box(0, 0, 100, 100, GOLD), disc(50, 50, 8, BLUE)]), put(2, 2))), 50, 50), 0);
  // Also where the thing itself reaches the border.
  const standing = bodyOf(find(draw(50, 50, [box(0, 0, 50, 50, GOLD), box(15, 10, 35, 50, BLUE), disc(25, 25, 4, GOLD)]), put(2, 2)));
  assert.deepEqual([at(standing, 2, 2), at(standing, 20, 45), at(standing, 25, 25)], [255, 0, 0]);
  const thing = bodyOf(find(picture, put(25, 12)));
  assert.deepEqual([at(thing, 25, 12), at(thing, 25, 25), at(thing, 2, 2)], [255, 255, 0], 'and the thing still has its button');
});

test('a crumb of the area at the edge of a button does not make the button a thing of its own', () => {
  // Between a seam and the button lie two px in the colour of the cloth that hang together with nothing.
  const seam = [box(10, 17, 50, 20, GOLD), box(20, 19, 22, 20, BLUE), box(20, 20, 22, 21, RED), box(15, 21, 27, 31, RED)];
  const mask = look(draw(60, 60, [box(4, 4, 56, 56, BLUE), ...seam]), [put(8, 8)], null, { tolerance: 26, isNear: false });
  assert.deepEqual([at(mask, 21, 26), at(bodyOf(mask), 21, 26)], [0, 255]);
});

test('what somebody took away does not belong to the body', () => {
  const taken = find(cloth, put(8, 8), put(20, 28, 'less'));
  assert.deepEqual([at(bodyOf(taken), 16, 13), at(bodyOf(taken), 20, 28)], [255, 0], 'with the wand');
  const hole = within([{ x: 14, y: 22 }, { x: 26, y: 22 }, { x: 26, y: 34 }, { x: 14, y: 34 }], cloth);
  const drawn = changed(find(cloth, put(8, 8)), (mask) => joined(mask, hole, 'less'));
  assert.deepEqual([at(bodyOf(drawn), 16, 13), at(bodyOf(drawn), 20, 28)], [255, 0], 'with the lasso');
  const later = look(cloth, [put(16, 13, 'more')], drawn, NEAR);
  assert.deepEqual([at(bodyOf(later), 28, 13), at(bodyOf(later), 20, 28)], [255, 0], 'and the wand once more after that');
});

test('what somebody took away does not turn the rest into a frame', () => {
  const picture = draw(60, 60, [box(4, 4, 56, 56, BLUE), box(10, 6, 54, 46, RED), box(10, 49, 50, 53, GOLD)]);
  const both = (mask: Mask) => [at(bodyOf(mask), 30, 25), at(bodyOf(mask), 30, 51)];
  assert.deepEqual(both(find(picture, put(6, 6))), [0, 0]);
  assert.deepEqual(both(find(picture, put(6, 6), put(30, 25, 'less'))), [0, 255]);
});

test('kept within a line drawn around it, a cloth still has its stitches', () => {
  const mask = look(cloth, [put(8, 8, 'both')], within([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 50, y: 50 }, { x: 0, y: 50 }], cloth), NEAR);
  assert.deepEqual([at(mask, 8, 8), at(mask, 16, 13), at(mask, 2, 2)], [255, 0, 0]);
  assert.deepEqual([at(bodyOf(mask), 16, 13), at(bodyOf(mask), 20, 28), at(bodyOf(mask), 2, 2)], [255, 255, 0]);
});

test('a slider can follow it on a large picture', () => {
  for (const [side, most] of [[1024, 40], [2048, 150]] as const) {
    const picture = draw(side / 16, side / 16, [disc(side / 32, side / 32, side / 36, BLUE), ring(side / 32, side / 32, side / 50, 2, BROWN)], RED);
    const large = { data: new Uint8ClampedArray(side * side * 4), width: side, height: side };
    const [from, to] = [new Uint32Array(picture.data.buffer), new Uint32Array(large.data.buffer)];
    for (let i = 0; i < to.length; i++) to[i] = from[((i / side) >> 4) * picture.width + ((i % side) >> 4)]!;
    const ms = quickest(() => find(large, put(side / 2, side / 2)));
    assert.ok(ms < most, `${side} px: ${ms} ms`);
  }
});
