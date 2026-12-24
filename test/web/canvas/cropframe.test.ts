/** The frame around the part that shall be cut out: where it begins, and what comes of it when a hand pulls. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Size } from '../../../src/core/box.ts';
import type { Frame } from '../../../src/shared/types.ts';
import { firstFrame, isWhole, moved, pictureIn, pulled, shaped, type Pull } from '../../../src/web/canvas/cropframe.ts';

const PICTURE: Size = { w: 400, h: 300 };
const frame = (left: number, top: number, right: number, bottom: number): Frame => ({ left, top, right, bottom });
const sides = ({ left, top, right, bottom }: Frame) => [left, top, right, bottom];
const pull = (from: Frame, grip: Pull['grip'], by: Pull['by'], more: Partial<Pull> = {}, picture = PICTURE) =>
  sides(pulled(from, { grip, by, shape: null, isCentred: false, ...more }, picture));
const [LEFT, RIGHT, TOP, BOTTOM] = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
const [NW, NE, SE] = [[-1, -1], [1, -1], [1, 1]] as const;
const SQUARE = { w: 1, h: 1 };

test('it begins a tenth inside of every side, in whole px, and is the whole of a picture that is hardly larger than it may be', () => {
  assert.deepEqual(sides(firstFrame({ w: 432, h: 335 })), [43, 34, 389, 301]);
  assert.deepEqual([sides(firstFrame({ w: 9, h: 5 })), sides(firstFrame({ w: 10, h: 8 }))], [[0, 0, 9, 5], [1, 0, 9, 8]]);
});

test('a side goes where the hand went, in whole px, and the others stay', () => {
  const from = frame(100, 50, 300, 250);
  assert.deepEqual(pull(from, LEFT, [-20.4, 90]), [80, 50, 300, 250]);
  assert.deepEqual(pull(from, RIGHT, [20.6, 90]), [100, 50, 321, 250]);
  assert.deepEqual([pull(from, TOP, [90, 7]), pull(from, BOTTOM, [90, -7])], [[100, 57, 300, 250], [100, 50, 300, 243]]);
  assert.deepEqual(pull(from, NE, [10, 20]), [100, 70, 310, 250], 'a corner is two of them');
});

test('it never leaves the picture and never gets smaller than 8 px', () => {
  const from = frame(100, 50, 300, 250);
  assert.deepEqual(pull(from, NW, [-999, -999]), [0, 0, 300, 250]);
  assert.deepEqual(pull(from, SE, [999, 999]), [100, 50, 400, 300]);
  assert.deepEqual([pull(from, NW, [999, 999]), pull(from, SE, [-999, -999])], [[292, 242, 300, 250], [100, 50, 108, 58]]);
  assert.deepEqual([sides(moved(from, [999, -999], PICTURE)), sides(moved(from, [-3.4, 2.6], PICTURE))], [[200, 0, 400, 200], [97, 53, 297, 253]]);
  assert.deepEqual(pull(frame(0, 0, 5, 9), SE, [-9, -9], {}, { w: 5, h: 9 }), [0, 0, 5, 8], 'a picture that is smaller itself');
});

test('with a shape to keep a corner goes as far as the hand both ways, and the corner across from it stays', () => {
  const from = frame(100, 50, 200, 150);
  assert.deepEqual(pull(from, SE, [40, 10], { shape: SQUARE }), [100, 50, 240, 190]);
  assert.deepEqual(pull(from, NW, [-10, -30], { shape: SQUARE }), [70, 20, 200, 150]);
  assert.deepEqual(pull(from, SE, [999, 0], { shape: SQUARE }), [100, 50, 350, 300], 'as far as the picture reaches');
  assert.deepEqual(pull(frame(0, 0, 40, 30), SE, [-999, -999], { shape: { w: 4, h: 3 } }), [0, 0, 11, 8], 'neither side below 8 px');
});

test('with a shape to keep every side pulls the others along, around their middle, and those make way at the edge', () => {
  const from = frame(100, 100, 200, 200);
  assert.deepEqual(pull(from, RIGHT, [20, 0], { shape: SQUARE }), [100, 90, 220, 210]);
  assert.deepEqual(pull(from, TOP, [0, -20], { shape: SQUARE }), [90, 80, 210, 200]);
  assert.deepEqual(pull(frame(100, 10, 200, 110), RIGHT, [60, 0], { shape: SQUARE }), [100, 0, 260, 160]);
  assert.deepEqual(pull(from, RIGHT, [999, 0], { shape: SQUARE }), [100, 0, 400, 300]);
});

test('from the middle both sides move, up to the edge that is nearer', () => {
  const from = frame(100, 100, 200, 180);
  assert.deepEqual(pull(from, RIGHT, [30, 0], { isCentred: true }), [70, 100, 230, 180]);
  assert.deepEqual(pull(from, NW, [-30, -10], { isCentred: true }), [70, 90, 230, 190]);
  assert.deepEqual(pull(from, RIGHT, [999, 0], { isCentred: true }), [0, 100, 300, 180]);
  assert.deepEqual(pull(frame(100, 100, 200, 200), SE, [20, 5], { isCentred: true, shape: SQUARE }), [80, 80, 220, 220]);
  assert.deepEqual(pull(frame(100, 10, 200, 110), SE, [90, 90], { isCentred: true, shape: SQUARE }), [90, 0, 210, 120], 'with a shape the nearest of all four');
});

test('a hand that has not moved changes nothing, also where whole px do not have the shape', () => {
  for (const shape of [null, { w: 4, h: 3 }]) for (const isCentred of [false, true]) assert.deepEqual(pull(frame(10, 10, 112, 87), SE, [0.4, -0.4], { shape, isCentred }), [10, 10, 112, 87]);
});

test('another shape takes the same place and about as much of the picture, as long as that has room for it', () => {
  assert.deepEqual(sides(shaped(frame(100, 100, 300, 200), SQUARE, PICTURE)), [130, 80, 271, 221]);
  assert.deepEqual(sides(shaped(frame(0, 0, 400, 300), { w: 3, h: 4 }, PICTURE)), [88, 0, 313, 300]);
  assert.deepEqual(sides(shaped(frame(300, 0, 400, 300), { w: 4, h: 3 }, PICTURE)), [200, 75, 400, 225], 'moved in from the edge');
  let now = frame(100, 100, 220, 190);
  for (let n = 0; n < 20; n++) for (const shape of [SQUARE, { w: 4, h: 3 }, { w: 3, h: 4 }]) now = shaped(now, shape, PICTURE);
  assert.ok(Math.abs((now.right - now.left) * (now.bottom - now.top) - 120 * 90) < 200, `it does not shrink on the way: ${sides(now)}`);
});

test('whatever a hand does, the frame lies in the picture, in whole px, and has its shape as near as whole px allow', () => {
  // The same numbers every time.
  let seed = 5;
  const any = (most: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed % most; };
  for (let n = 0; n < 20_000; n++) {
    const picture = { w: 12 + any(600), h: 12 + any(600) };
    const [w, h] = [8 + any(picture.w - 7), 8 + any(picture.h - 7)];
    const [left, top] = [any(picture.w - w + 1), any(picture.h - h + 1)];
    const shape = [null, SQUARE, { w: 4, h: 3 }, { w: 3, h: 4 }][any(4)]!;
    const from = shape ? shaped(frame(left, top, left + w, top + h), shape, picture) : frame(left, top, left + w, top + h);
    const grip = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]][any(8)] as unknown as Pull['grip'];
    const to = pulled(from, { grip, by: [any(900) - 450.5, any(900) - 450.5], shape, isCentred: any(2) > 0 }, picture);
    const [wide, high] = [to.right - to.left, to.bottom - to.top];
    const isFine = sides(to).every(Number.isInteger) && to.left >= 0 && to.top >= 0 && to.right <= picture.w && to.bottom <= picture.h && wide >= 8 && high >= 8;
    const off = shape ? Math.min(Math.abs(high - (wide * shape.h) / shape.w), Math.abs(wide - (high * shape.w) / shape.h)) : 0;
    assert.ok(isFine && off <= 0.5, JSON.stringify({ picture, from, grip, shape, to }));
  }
});

test('the picture lies in its tile as the browser fits it in there, and the whole of it is no part', () => {
  assert.deepEqual(pictureIn({ x: 100, y: 200, w: 168, h: 135 }, { w: 432, h: 335 }), { x: 110, y: 200 + (135 - (335 * 148) / 432) / 2, w: 148, h: (335 * 148) / 432 });
  assert.deepEqual(pictureIn({ x: 0, y: 0, w: 168, h: 44 }, { w: 1480, h: 100 }), { x: 10, y: 17, w: 148, h: 10 }, 'a very flat one stands in the middle');
  assert.deepEqual([isWhole(frame(0, 0, 400, 300), PICTURE), isWhole(frame(0, 0, 400, 299), PICTURE)], [true, false]);
});
