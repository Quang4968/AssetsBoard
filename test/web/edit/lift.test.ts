/** A chosen part of the picture: lifted off, carried, turned, scaled, and laid down again. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pixels } from '../../../src/shared/types.ts';
import { look } from '../../../src/web/edit/flood.ts';
import { laid, lift, widened } from '../../../src/web/edit/lift.ts';
import { madeSource, type Area, type Look, type Mask, type Piece } from '../../../src/web/edit/look.ts';
import { BLUE, box, type Colour, disc, draw, GREEN, mass, pixel, RED, type Shape } from '../image/draw.ts';
import { quickest } from '../../speed.ts';

const SIZE = { width: 120, height: 100 };
const picture = (shapes: Shape[], ground?: Colour) => draw(SIZE.width, SIZE.height, shapes, ground);
/** What this shape covers, by as much as it does. */
const area = ({ cover }: Pick<Shape, 'cover'>, { width, height } = SIZE): Area =>
  ({ mask: { data: Uint8ClampedArray.from({ length: width * height }, (_, i) => 255 * cover(i % width, Math.floor(i / width))), width, height }, seeds: [], before: null });
const taken = (from: Pixels, part: Area, isCopy = false): Piece => { const piece = lift({ picture: from, area: part }, isCopy); assert.ok(piece); return piece; };
const down = (piece: Piece, change: Partial<Piece> = {}) => { const { picture: now, area: went } = laid({ ...piece, ...change }); return { now, mask: went!.mask }; };
const bytes = ({ data }: Pixels | Mask) => Buffer.from(data).toString('base64');
const motley = () => ({ data: Uint8ClampedArray.from({ length: SIZE.width * SIZE.height * 4 }, (_, i) => (i * 7919 + (i >> 6) * 31) % 256), ...SIZE });

test('laid down where it was, every byte is as before, also below a soft edge and where it can be seen through', () => {
  const from = motley();
  const was = bytes(from);
  for (const shape of [disc(50, 40, 21.3, RED), box(0, 0, 30, 100, RED), { cover: (x: number) => x / 120 }]) {
    const piece = taken(from, area(shape));
    assert.equal(bytes(down(piece).now), was);
    // Away and back again, and once around itself.
    down(piece, { dx: 13, turn: 40 });
    assert.equal(bytes(down(piece, { turn: 360 }).now), was);
    assert.equal(bytes(down(piece).mask), bytes(area(shape).mask), 'the area too');
  }
  assert.equal(bytes(from), was, 'nothing is changed in the picture it was taken from');
});

test('carried by whole pixels it stays as sharp as it was and leaves a hole', () => {
  const from = motley();
  const { now, mask } = down(taken(from, area(box(20, 30, 50, 60, RED))), { dx: 40, dy: -7 });
  for (let y = 0; y < 100; y++) for (let x = 0; x < 120; x++) {
    const [came, left] = [x >= 60 && x < 90 && y >= 23 && y < 53, x >= 20 && x < 50 && y >= 30 && y < 60];
    // A part that can be seen through lies over what is there, one that is solid takes its place.
    if (came && pixel(from, x - 40, y + 7)[3] === 255) assert.deepEqual(pixel(now, x, y), pixel(from, x - 40, y + 7));
    if (!came) assert.deepEqual(pixel(now, x, y).slice(left ? 3 : 0), left ? [0] : pixel(from, x, y));
    assert.equal(mask.data[y * 120 + x], came ? 255 : 0, 'the area goes along');
  }
});

test('it is always made anew from what was lifted: many small turns are one large one', () => {
  const piece = taken(picture([disc(60, 50, 30, RED), disc(70, 45, 9, BLUE)]), area(disc(62, 50, 24, RED)));
  let now = piece;
  for (let n = 1; n <= 30; n++) now = laid({ ...now, turn: n * 3, dx: n, scale: 1 + n / 60 }).piece!;
  assert.equal(bytes(laid(now).picture), bytes(down(piece, { turn: 90, dx: 30, scale: 1.5 }).now));
  assert.equal(now.picture, piece.picture);
});

test('flips and quarter turns keep every pixel, also when it is wider than high by an odd number', () => {
  const from = motley();
  for (let i = 3; i < from.data.length; i += 4) from.data[i] = 255;
  /** The colour in each corner of the area: left and right above, right and left below. */
  const corners = ({ now, mask }: ReturnType<typeof down>) => {
    const hit = [...mask.data.keys()].filter((i) => mask.data[i]);
    const [x, y] = [hit.map((i) => i % 120), hit.map((i) => Math.floor(i / 120))];
    const [left, top, right, bottom] = [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
    return [[left, top], [right, top], [right, bottom], [left, bottom]].map(([u, v]) => pixel(now, u!, v!).join());
  };
  const colours = ({ now, mask }: ReturnType<typeof down>) =>
    [...mask.data.keys()].filter((i) => mask.data[i]).map((i) => new Uint32Array(now.data.buffer)[i]!).sort((a, b) => a - b).join();
  for (const [right, bottom] of [[57, 60], [58, 60], [57, 61]] as const) {
    const piece = taken(from, area(box(20, 30, right, bottom, RED)));
    const before = down(piece);
    const [a, b, c, d] = corners(before);
    for (const [change, wanted] of [
      [{ turn: 90 }, [d, a, b, c]], [{ turn: -90 }, [b, c, d, a]], [{ turn: 180 }, [c, d, a, b]],
      [{ isFlippedX: true }, [b, a, d, c]], [{ isFlippedY: true, turn: 90 }, [a, d, c, b]],
    ] as const) {
      const made = down(piece, change);
      assert.deepEqual([corners(made), colours(made)], [wanted, colours(before)], JSON.stringify(change));
    }
  }
});

test('a copy leaves the picture below it as it is', () => {
  const from = motley();
  const piece = taken(from, area(disc(40, 50, 20, RED)), true);
  assert.equal(piece.ground, from);
  const { now } = down(piece, { dx: 50 });
  for (let y = 0; y < 100; y++) for (let x = 0; x < 65; x++) assert.deepEqual(pixel(now, x, y), pixel(from, x, y));
  assert.ok(pixel(now, 90, 50)[3]! >= pixel(from, 40, 50)[3]!);
});

test('what the wand left out inside of its part goes along, what lies outside does not', () => {
  const cloth = picture([disc(50, 50, 30, BLUE), disc(50, 50, 5, RED)]);
  const ring = { cover: (x: number, y: number) => disc(50, 50, 30, BLUE).cover(x, y) - disc(50, 50, 5, RED).cover(x, y) };
  const found = (from: Pixels): Area => ({ mask: look(from, [{ x: 40, y: 50, way: 'new' }], null, { tolerance: 26, isNear: true }), seeds: [], before: null });
  const byWand = down(taken(cloth, found(cloth)), { dx: 25 });
  assert.deepEqual([pixel(byWand.now, 75, 50), pixel(byWand.now, 35, 50)[3], byWand.mask.data[50 * 120 + 75]], [[...RED, 255], 0, 255]);
  const byHand = down(taken(cloth, area(ring)), { dx: 40 });
  assert.deepEqual([pixel(byHand.now, 50, 50), pixel(byHand.now, 90, 50)[3]], [[...RED, 255], 0], 'an outline by hand is meant as it was drawn');
  // Open to one side it is a bay, not a hole.
  const bay = picture([disc(50, 50, 30, BLUE), box(50, 46, 85, 54, RED)]);
  assert.equal(down(taken(bay, found(bay)), { dx: 0, dy: 45 }).mask.data[95 * 120 + 70], 0);
});

test('what the wand chose leaves no thin line of its colour where it was', () => {
  const from = picture([disc(50, 50, 20.4, BLUE)], RED);
  const piece = taken(from, { mask: look(from, [{ x: 50, y: 50, way: 'new' }], null, { tolerance: 26, isNear: true }), seeds: [], before: null });
  const { now } = down(piece, { dx: 45 });
  const tinged: string[] = [];
  for (let y = 25; y < 75; y++) for (let x = 25; x < 50; x++) {
    const [red, , blue, alpha] = pixel(now, x, y) as [number, number, number, number];
    if (alpha > 40 && blue - BLUE[2] > -40 && red < RED[0] - 40) tinged.push(`${x},${y}`);
  }
  assert.deepEqual(tinged, []);
  assert.equal(bytes(down(piece).now), bytes(from), 'back in its place nothing is missing');
});

test('a round part turned in its place leaves no line around it', () => {
  const piece = taken(picture([], RED), area(disc(59.5, 49.5, 30, RED)));
  /** Alpha of the pixels its edge goes through. Two soft edges that cover each other only by chance let a fifth of the ground through. */
  const rim = ({ now }: { now: Pixels }) => {
    const found: number[] = [];
    for (let y = 0; y < 100; y++) for (let x = 0; x < 120; x++) if (Math.abs(Math.hypot(x - 59.5, y - 49.5) - 30) < 0.5) found.push(pixel(now, x, y)[3]!);
    return found;
  };
  for (const change of [{ turn: 180 }, { isFlippedX: true }, { isFlippedY: true, turn: 90 }]) {
    assert.equal(Math.min(...rim(down(piece, change))), 255, JSON.stringify(change));
  }
  for (const turn of [10, 33, -71]) {
    const all = rim(down(piece, { turn }));
    const mean = all.reduce((a, b) => a + b) / all.length;
    assert.ok(mean > 240 && Math.min(...all) > 195, `${turn}: ${mean.toFixed()}, at least ${Math.min(...all)}`);
  }
});

test('a soft edge mixes with what it comes to lie on, without a dark or a light seam', () => {
  const two = picture([box(0, 0, 60, 100, RED), box(60, 0, 120, 100, RED)]);
  const { now } = down(taken(two, area(disc(30, 50, 15.4, RED))), { dx: 55, turn: 17, scale: 1.2 });
  for (let y = 0; y < 100; y++) for (let x = 62; x < 120; x++) assert.deepEqual(pixel(now, x, y), [...RED, 255]);
  const over = down(taken(picture([box(0, 0, 60, 100, RED), box(60, 0, 120, 100, GREEN)]), area(disc(30, 50, 15.4, RED))), { dx: 60 }).now;
  for (let x = 62; x < 120; x++) {
    const [red, green, blue, alpha] = pixel(over, x, 50) as [number, number, number, number];
    const share = (red - GREEN[0]) / (RED[0] - GREEN[0]);
    const off = [green, blue].map((value, n) => Math.abs(value - GREEN[n + 1]! - (RED[n + 1]! - GREEN[n + 1]!) * share));
    assert.ok(alpha === 255 && Math.max(...off) <= 1.5, `${[red, green, blue, alpha]}`);
  }
});

test('what is carried out over the edge comes back whole', () => {
  const from = picture([disc(60, 50, 40, RED)]);
  const piece = taken(from, area(disc(60, 50, 18, RED)));
  const out = laid({ ...piece, dx: 500, dy: -300 });
  assert.deepEqual([mass(out.picture) < mass(from) - 900, Math.max(...out.area!.mask.data)], [true, 0]);
  assert.equal(bytes(laid({ ...out.piece!, dx: 0, dy: 0 }).picture), bytes(from));
  const half = down(piece, { dx: 59 });
  assert.equal(half.mask.data[50 * 120 + 119], 255);
});

test('a part over the edge gets room, as much on both sides, and everything else goes along', () => {
  const from = picture([box(30, 20, 90, 80, RED), box(40, 10, 60, 20, BLUE)]);
  const piece = taken(from, area(box(40, 10, 60, 20, RED)));
  const around: Pick<Look, 'words' | 'sources' | 'adjust' | 'tilt'> = {
    words: [{ text: 'a', x: 50, y: 40, size: 9, colour: '#fff', outline: true, turn: 0 }], sources: [madeSource('Ảnh lúc mở', from)], adjust: null, tilt: null,
  };
  const wide = (change: Partial<Piece>) => widened({ ...laid({ ...piece, ...change }), ...around });
  assert.equal(wide({ dy: -9 }), null, 'there is room');
  const { picture: now, area: went, words, sources, piece: next } = wide({ dy: -25, dx: 5 })!;
  // It lies 15 px over the upper edge: 15 px more above and below, and none at the sides.
  assert.deepEqual([now!.width, now!.height, mass(now!)], [120, 130, mass(from)], 'nothing is cut off');
  assert.deepEqual([pixel(now!, 45, 0), pixel(now!, 64, 9), pixel(now!, 60, 60)], [[...BLUE, 255], [...BLUE, 255], [...RED, 255]]);
  assert.equal(went!.mask.data[0 * 120 + 45], 255, 'the area');
  assert.deepEqual([words![0]!.x, words![0]!.y, pixel(sources![0]!.picture, 45, 30)], [50, 55, [...BLUE, 255]], 'letters, and what lost parts come back from');
  const home = laid({ ...next!, dx: 0, dy: 0 }).picture;
  for (let y = 0; y < 100; y++) for (let x = 0; x < 120; x++) assert.deepEqual(pixel(home, x, y + 15), pixel(from, x, y));
  const far = wide({ dx: 5000 })!;
  assert.ok(far.picture!.width <= 2048 && far.picture!.height === 100, 'but no picture as wide as a street');
});

test('made much larger and carried from there, it is the same as drawn at once', () => {
  const from = motley();
  const at = (change: Partial<Piece>) => { const { now, mask } = down(taken(from, area(disc(60, 50, 30, RED))), change); return bytes(now) + bytes(mask); };
  const piece = taken(from, area(disc(60, 50, 30, RED)));
  // First only what lies on the picture, then what comes into sight, then a place where nothing of it does.
  for (const change of [{ scale: 3 }, { scale: 3, dx: 70 }, { scale: 3, dx: -65, dy: 40 }, { scale: 3, dx: 900 }, { scale: 3, dx: -20 }, { scale: 2.9, dx: -20 }]) {
    const { now, mask } = down(piece, change);
    assert.equal(bytes(now) + bytes(mask), at(change), JSON.stringify(change));
  }
});

test('where there is nothing nothing is lifted', () => {
  const from = picture([disc(60, 50, 10, RED)]);
  for (const part of [null, area(box(0, 0, 0, 0, RED)), area(box(0, 0, 20, 20, RED))]) assert.equal(lift({ picture: from, area: part }), null);
});

test('a part of 400 px on a picture of 1024 px follows the hand', () => {
  const from = draw(1024, 1024, [], RED);
  const piece = taken(from, area(box(300, 300, 700, 700, RED), from));
  const [carried, turned] = [quickest((n) => laid({ ...piece, dx: n })), quickest((n) => laid({ ...piece, turn: 20 + n }))];
  // Alone on the machine it is 1 and 7 ms.
  assert.ok(carried < 12 && turned < 25, `carried ${carried.toFixed(1)} ms, turned ${turned.toFixed(1)} ms`);
  // Nearly all of the picture made larger: most of it lies outside then.
  const all = taken(from, area(box(50, 50, 970, 970, RED), from));
  const larger = quickest((n) => laid({ ...all, scale: 2.4 + n / 50 }));
  assert.ok(larger < 110, `made larger ${larger.toFixed(1)} ms`);
});
