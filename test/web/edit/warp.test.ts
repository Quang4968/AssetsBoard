/** Pictures that are turned, flipped and scaled: exact where they can be, smooth where they can not. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pixels } from '../../../src/shared/types.ts';
import { sourcesIn, turned } from '../../../src/web/edit/lean.ts';
import { madeSource, type Mask, type Words } from '../../../src/web/edit/look.ts';
import { moved, room, UPRIGHT, warp, type Pose } from '../../../src/web/edit/warp.ts';
import { crop } from '../../../src/web/image/pixels.ts';
import { BLUE, BROWN, box, disc, draw, GREEN, mass, pixel, RED, withHaze } from '../image/draw.ts';
import { quickest } from '../../speed.ts';

const pose = (change: Partial<Pose>): Pose => ({ ...UPRIGHT, ...change });
/** On a sheet with some room around, as even or odd as the picture. */
const turn = (picture: Pixels, change: Partial<Pose>, mask: Mask | null = null) => {
  const { width, height } = room(picture, pose(change));
  return warp({ picture, mask }, pose(change), { width: width + 4 + ((width + picture.width) % 2), height: height + 4 + ((height + picture.height) % 2) });
};
/** Another colour in every pixel, also where nothing can be seen. */
const motley = (width: number, height: number): Pixels =>
  ({ data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, i) => (i * 7919 + (i >> 5) * 31) % 256), width, height });
const whole = (picture: Pixels) => ({ picture, words: [], area: null });
const bytes = ({ data, width, height }: Pixels) => [width, height, Buffer.from(data).toString('base64')].join();

test('a quarter turn puts every pixel exactly where it belongs, four of them give back every byte', () => {
  const picture = motley(7, 4);
  const once = turned(whole(picture), { turn: 90 }).picture;
  assert.deepEqual([once.width, once.height], [4, 7]);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 7; x++) assert.deepEqual(pixel(once, 3 - y, x), pixel(picture, x, y), 'the top goes to the right');
  let now = picture;
  for (let n = 0; n < 4; n++) now = turned(whole(now), { turn: 90 }).picture;
  assert.equal(bytes(now), bytes(picture));
  assert.equal(bytes(turned(whole(picture), { turn: -90 }).picture), bytes(turned(whole(once), { turn: 180 }).picture), 'the other way round');
});

test('flips are exact too', () => {
  const picture = motley(5, 3);
  const [level, upright] = [turned(whole(picture), { isFlippedX: true }).picture, turned(whole(picture), { isFlippedY: true }).picture];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 5; x++) {
    const one = pixel(picture, x, y);
    assert.deepEqual([pixel(level, 4 - x, y), pixel(upright, x, 2 - y)], [one, one]);
  }
  assert.equal(bytes(turned(whole(level), { isFlippedX: true }).picture), bytes(picture));
});

test('however it is turned and scaled, no other colour comes up at its edge', () => {
  const picture = draw(120, 120, [disc(59.5, 59.5, 40, RED)]);
  // What lies under the empty pixels is a loud green.
  for (let i = 0; i < picture.data.length; i += 4) if (!picture.data[i + 3]) picture.data.set([0, 255, 0], i);
  for (const change of [{ turn: 7 }, { turn: 33, scale: 0.7 }, { turn: 45, scale: 0.21 }, { turn: -120, scale: 2.5 }, { scale: 1.37 }]) {
    const { data } = turn(picture, change).picture;
    for (let i = 0; i < data.length; i += 4) {
      const [red, green, blue, alpha] = data.subarray(i, i + 4) as unknown as [number, number, number, number];
      const off = Math.max(...[red - RED[0], green - RED[1], blue - RED[2]].map(Math.abs));
      // The fainter a pixel, the coarser its colour is stored: compare what the eye gets.
      assert.ok(!alpha || off * alpha <= 2 * 255, `${JSON.stringify(change)}: ${red} ${green} ${blue} ${alpha}`);
    }
  }
});

/** What comes of a disc, compared with a disc of the same weight drawn as it should be: the largest difference in alpha. Stairs are half a pixel. */
function roughness(picture: Pixels, change: Partial<Pose>): number {
  const made = turn(picture, change).picture;
  const radius = Math.sqrt(mass(made) / Math.PI);
  let most = 0;
  for (let y = 0; y < made.height; y++) {
    for (let x = 0; x < made.width; x++) {
      const inside = Math.min(1, Math.max(0, radius + 0.5 - Math.hypot(x + 0.5 - made.width / 2, y + 0.5 - made.height / 2)));
      most = Math.max(most, Math.abs(pixel(made, x, y)[3]! / 255 - inside));
    }
  }
  return most;
}
test('edges have no stairs when a thing is made smaller', () => {
  const fine = draw(240, 240, [disc(119.5, 119.5, 100, RED)]);
  // Cut out hard, every pixel in or out: from half the size on that cannot be seen any more either.
  const hard = draw(240, 240, [{ colour: RED, alpha: 1, cover: (x, y) => (Math.hypot(x - 119.5, y - 119.5) < 100 ? 1 : 0) }]);
  assert.ok(roughness(hard, {}) > 0.45, 'that is what stairs look like');
  for (const scale of [0.9, 0.75, 0.6, 0.52, 0.5, 0.4, 0.3, 0.2]) for (const degrees of [0, 20]) {
    for (const picture of scale > 0.5 ? [fine] : [fine, hard]) {
      const rough = roughness(picture, { scale, turn: degrees });
      assert.ok(rough < 0.27, `at ${scale}, turned by ${degrees}: ${rough.toFixed(2)}`);
    }
  }
});

test('nor when it is made larger', () => {
  const { picture: { data, width, height } } = turn(draw(60, 60, [disc(29.5, 29.5, 20, RED)]), { scale: 2.5, turn: 12 });
  let most = 0;
  for (let y = 1; y < height; y++) for (let x = 1; x < width; x++) {
    const at = (y * width + x) * 4 + 3;
    most = Math.max(most, Math.abs(data[at]! - data[at - 4]!), Math.abs(data[at]! - data[at - width * 4]!));
  }
  assert.ok(most < 150, `the step from one pixel to the next: ${most}`);
});

test('it keeps its weight, and thin lines stay', () => {
  const item = draw(300, 260, [disc(140, 130, 90, RED, 0.7), disc(150, 130, 40, BLUE)]);
  for (const [scale, degrees] of [[1, 31], [0.8, 0], [0.55, -70], [0.3, 10], [2, 45]] as const) {
    const now = mass(turn(item, { scale, turn: degrees }).picture) / scale ** 2;
    assert.ok(Math.abs(now / mass(item) - 1) < 0.01, `${scale}, ${degrees}: ${now / mass(item)}`);
  }
  // One pixel wide, at every distance from the middle of a new pixel.
  for (const scale of [0.2, 0.55]) for (const left of [40, 41, 42, 43, 44]) {
    const { picture } = turn(draw(100, 100, [box(left, 0, left + 1, 100, BROWN)]), { scale });
    const row = Array.from({ length: picture.width }, (_, x) => pixel(picture, x, 10)[3]!);
    assert.ok(Math.abs(row.reduce((a, b) => a + b) / (255 * scale) - 1) < 0.15, `${scale}: ${row}`);
  }
});

test('the area goes along with the picture, pixel for pixel', () => {
  const picture = draw(90, 60, [disc(40, 30, 22, GREEN)]);
  const mask: Mask = { data: Uint8ClampedArray.from({ length: 90 * 60 }, (_, i) => picture.data[i * 4 + 3]!), width: 90, height: 60 };
  for (const change of [{ turn: 90 }, { isFlippedX: true }, { turn: 25, scale: 0.6 }, { scale: 1.8, turn: -8, isFlippedY: true }]) {
    const made = turn(picture, change, mask);
    const off = made.mask!.data.map((share, i) => Math.abs(share - made.picture.data[i * 4 + 3]!));
    // Of the picture nothing is left where it would have less than half of an alpha of 1.
    assert.ok(Math.max(...off) <= 1, `${JSON.stringify(change)}: ${Math.max(...off)}`);
  }
});

test('the sheet grows so that nothing is cut off, and its middle stays the middle', () => {
  const solid = draw(200, 120, [], RED);
  for (const degrees of [-45, -13, 1, 20, 45]) {
    const { picture } = turned(whole(solid), { turn: degrees });
    const { width, height } = picture;
    const wide = warp({ picture: solid, mask: null }, pose({ turn: degrees }), { width: width + 40, height: height + 40 }).picture;
    assert.equal(mass(picture), mass(wide), `${degrees}: as much of it as where there is a lot of room`);
    const [cos, sin] = [Math.cos(degrees * Math.PI / 180), Math.abs(Math.sin(degrees * Math.PI / 180))];
    assert.ok(width - 200 * cos - 120 * sin < 2 && height - 200 * sin - 120 * cos < 2, 'and it is no larger than it has to be');
    assert.deepEqual([(width - 200) % 2, (height - 120) % 2], [0, 0]);
  }
});

test('a part of the sheet alone is just that part of the whole', () => {
  const picture = withHaze(draw(60, 44, [disc(20, 15, 12, RED), box(30, 10, 55, 40, BLUE)]));
  const mask = { data: Uint8ClampedArray.from({ length: 60 * 44 }, (_, i) => picture.data[i * 4 + 3]!), width: 60, height: 44 };
  for (const change of [{ turn: 90 }, { turn: 17 }, { scale: 2.5 }, { scale: 0.6, turn: -33 }, { scale: 1.4, isFlippedX: true }, { isFlippedY: true }]) {
    const size = room(picture, pose(change));
    const whole = warp({ picture, mask }, pose(change), size);
    for (const only of [{ left: 7, top: 5, right: 31, bottom: 22 }, { left: 0, top: 9, right: size.width, bottom: 10 }, { left: 4, top: 4, right: 4, bottom: 4 }]) {
      const part = warp({ picture, mask }, pose(change), size, only);
      assert.deepEqual(part.picture, crop(whole.picture, only), JSON.stringify([change, only]));
      const rows = Array.from({ length: only.bottom - only.top }, (_, y) => [...whole.mask!.data.subarray((y + only.top) * size.width + only.left, (y + only.top) * size.width + only.right)]);
      assert.deepEqual([...part.mask!.data], rows.flat());
    }
  }
});

test('letters, the area and all sources turn along', () => {
  const picture = withHaze(draw(100, 60, [disc(80, 15, 6, RED)]));
  const other = draw(100, 60, [disc(80, 15, 6, BLUE)]);
  const line: Words = { text: 'Bé', x: 80.5, y: 15.5, size: 20, colour: '#ffffff', outline: true, turn: 0 };
  const mask = { data: Uint8ClampedArray.from({ length: 6000 }, (_, i) => picture.data[i * 4 + 3]!), width: 100, height: 60 };
  for (const change of [{ turn: 90 }, { turn: 30 }, { turn: -45 }, { isFlippedX: true }, { isFlippedY: true }]) {
    const made = turned({ picture, words: [line], area: { mask, seeds: [], before: null } }, change);
    const [first, second] = sourcesIn({ picture, sources: [madeSource('Ảnh lúc mở', picture), madeSource('Bản 2', other)] }, change, made.picture);
    const [{ x, y, text }] = made.words as [Words];
    const [column, row] = [Math.floor(x), Math.floor(y)];
    assert.equal(text, 'Bé');
    assert.deepEqual(pixel(made.picture, column, row), [...RED, 255], `${JSON.stringify(change)}: the letters lie on the red disc`);
    assert.equal(made.area!.mask.data[row * made.picture.width + column], 255);
    assert.deepEqual([first!.picture === made.picture, first!.name, second!.name], [true, 'Ảnh lúc mở', 'Bản 2'], 'one and the same picture is turned once');
    assert.deepEqual([pixel(second!.picture, column, row), second!.picture.width, second!.picture.height], [[...BLUE, 255], made.picture.width, made.picture.height]);
  }
});

test('a point goes where the picture goes', () => {
  const near = ({ x, y }: { x: number; y: number }) => [Math.round(x * 100) / 100 + 0, Math.round(y * 100) / 100 + 0];
  assert.deepEqual(near(moved({ x: 10, y: 0 }, pose({ turn: 90 }))), [0, 10], 'clockwise');
  assert.deepEqual(near(moved({ x: 10, y: 4 }, pose({ isFlippedX: true, scale: 2 }))), [-20, 8]);
  assert.deepEqual(near(moved({ x: 10, y: 0 }, pose({ turn: 30 }))), [8.66, 5]);
});

test('a whole picture of 1024 px leans while a hand waits', () => {
  const picture = draw(1024, 1024, [], RED);
  const ms = quickest((n) => turned(whole(picture), { turn: 5 + n }));
  // Alone on the machine it is 35 ms.
  assert.ok(ms < 100, `${ms.toFixed(1)} ms`);
});
