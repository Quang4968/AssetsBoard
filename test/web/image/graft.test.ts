/** Only the outlined part of a picture that was drawn anew goes into the old one, wherever and however large the new one was drawn. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { graft, lineOf } from '../../../src/web/image/graft.ts';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { blank, crop } from '../../../src/web/image/pixels.ts';
import { placed } from '../../../src/web/image/resize.ts';
import { BLUE, box, BROWN, disc, draw, GOLD, GREEN, PINK, pixel, RED, ring, type Colour, type Shape } from './draw.ts';

const [W, H] = [220, 280];
/** A figure with a head, two ears, a belly, feet and a sash: no two sides of it are alike. */
const BODY: Shape[] = [disc(70, 40, 26, BROWN), disc(150, 48, 22, BROWN), disc(110, 90, 62, BROWN), disc(110, 190, 80, BROWN), disc(60, 250, 26, GOLD), disc(160, 252, 24, GREEN),
  disc(88, 80, 8, BLUE), disc(134, 82, 8, BLUE), box(60, 205, 170, 212, GOLD), ring(110, 190, 60, 5, GOLD)];
const figure = (...more: Shape[]) => draw(W, H, [...BODY, ...more]);
const bow = (colour: Colour, by = 1): Shape[] => [disc(92, 140, 13 * by, colour), disc(128, 140, 13 * by, colour), disc(110, 140, 6 * by, GOLD)];
const old = figure(...bow(BLUE));

/** The file that shows the part: a round one, with so much room on all sides. */
const inside = (x: number, y: number, radius: number, room = 0): Pixels => draw(W + 2 * room, H + 2 * room, [box(0, 0, 0, 0, RED), { ...disc(x + room, y + room, radius, RED), cover: (u, v) => (Math.hypot(u - x - room, v - y - room) <= radius ? 1 : 0) }]);
const NECK = inside(110, 140, 42);
const isIn = ({ data, width }: Pixels, x: number, y: number) => data[(y * width + x) * 4 + 3]! > 127;

/** Drawn anew by a tool that redraws everything: so many times as large, narrower or wider, moved, and in other colours. */
function redrawn(picture: Pixels, scale: number, { sides = 1, move = [31, 17], tone = [1, 0] }: { sides?: number; move?: [number, number]; tone?: [number, number] } = {}): Pixels {
  const [across, down] = [scale * sides, scale / sides].map((by, n) => ({ step: 1 / by, start: -move[n]! / by })) as [{ step: number; start: number }, { step: number; start: number }];
  const made = placed(picture, { across, down }, Math.ceil(picture.width * scale * sides) + 60, Math.ceil((picture.height * scale) / sides) + 60);
  for (let i = 0; i < made.data.length; i++) if (i % 4 < 3) made.data[i] = made.data[i]! * tone[0] + tone[1];
  return made;
}
/** Drawn anew by a tool that keeps neither straight nor level: turned by so many degrees, and waved by so many px. */
function crooked(picture: Pixels, turn: number, bend: number): Pixels {
  const [side, scale] = [420, 1.3];
  const made = blank(side, side);
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180) / scale, Math.sin((turn * Math.PI) / 180) / scale];
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const [a, b] = [x - side / 2, y - side / 2];
    const [u, v] = [a * cos + b * sin + W / 2, b * cos - a * sin + H / 2];
    const at = [u + bend * Math.sin(v / 40), v + bend * Math.sin(u / 35 + 1)].map(Math.floor) as [number, number];
    // Straight between four pixels.
    const [right, low] = [u + bend * Math.sin(v / 40) - at[0], v + bend * Math.sin(u / 35 + 1) - at[1]];
    let sum = [0, 0, 0, 0];
    for (const [i, j, share] of [[0, 0, (1 - right) * (1 - low)], [1, 0, right * (1 - low)], [0, 1, (1 - right) * low], [1, 1, right * low]] as const) {
      const [px, py] = [at[0] + i, at[1] + j];
      if (px < 0 || py < 0 || px >= picture.width || py >= picture.height) continue;
      const one = pixel(picture, px, py);
      sum = sum.map((value, c) => value + share * (c < 3 ? one[c]! * one[3]! : one[3]!));
    }
    if (sum[3]! > 0.5) made.data.set([sum[0]! / sum[3]!, sum[1]! / sum[3]!, sum[2]! / sum[3]!, sum[3]!], (y * side + x) * 4);
  }
  return made;
}
/** The largest and the mean difference in the pixels that `where` names, colours counted by how much is seen of them. */
function apart(a: Pixels, b: Pixels, where: (x: number, y: number) => boolean): { most: number; mean: number } {
  let [most, sum, count] = [0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!where(x, y)) continue;
    const [one, other] = [pixel(a, x, y), pixel(b, x, y)];
    const off = Math.max(Math.abs(one[3]! - other[3]!), ...[0, 1, 2].map((c) => Math.abs(one[c]! * one[3]! - other[c]! * other[3]!) / 255));
    most = Math.max(most, off); sum += off; count++;
  }
  return { most, mean: sum / count };
}
const isOutside = (part: Pixels, room = 0) => (x: number, y: number) => !isIn(part, x + room, y + room);
/** Far enough inside for the seam to be over. */
const isDeep = (x: number, y: number) => Math.hypot(x - 110, y - 140) < 36;

test('outside of the part every byte stays, inside stands the new thing, whatever size and place the new picture has', () => {
  const wanted = figure(...bow(RED, 1.2));
  for (const [scale, sides] of [[0.94, 1], [1, 1], [1.06, 1.01], [2.9, 0.99], [0.6, 1]] as const) {
    const made = graft(old, redrawn(wanted, scale, { sides }), NECK)!;
    assert.ok(made, `scale ${scale} fits`);
    assert.deepEqual([made.width, made.height], [W, H]);
    assert.deepEqual(apart(old, made, isOutside(NECK)), { most: 0, mean: 0 }, `scale ${scale}`);
    for (let i = 0; i < old.data.length; i += 4) if (!isIn(NECK, (i / 4) % W, Math.floor(i / 4 / W))) assert.deepEqual(made.data.subarray(i, i + 4), old.data.subarray(i, i + 4));
    const { mean } = apart(wanted, made, isDeep);
    assert.ok(mean < (scale < 0.9 ? 4 : 2), `scale ${scale}: ${mean.toFixed(2)} off where the new thing is`);
  }
});

test('old and new run into each other over a few px just inside of the line', () => {
  // The new thing fills the part, so that every step to it is seen.
  const made = graft(old, redrawn(figure(disc(110, 140, 40, RED)), 1.2), inside(110, 140, 36))!;
  const reds = Array.from({ length: 11 }, (_, n) => pixel(made, 110 + 36 + 2 - n, 150)[0]!);
  const [first, last] = [BROWN[0], RED[0]];
  assert.ok(reds.every((red, n) => !n || red >= reds[n - 1]! - 1), `${reds}`);
  assert.ok(reds.filter((red) => red > first + 8 && red < last - 8).length >= 2, `more than one step: ${reds}`);
  assert.ok(Math.abs(reds.at(-1)! - last) < 4, `${reds}`);
});

test('colours that are off as a whole are led back, so that no seam is seen', () => {
  const came = redrawn(figure(...bow(RED)), 1.5, { tone: [0.88, 22] });
  const made = graft(old, came, NECK)!;
  // The belly beside the bow, just inside of the line and just outside.
  const [near, far] = [pixel(made, 110, 172), pixel(old, 110, 186)];
  assert.ok(near.every((value, c) => Math.abs(value - far[c]!) <= 4), `${near} beside ${far}`);
  assert.ok(Math.abs(pixel(made, 92, 140)[0]! - RED[0]) < 8, 'the new thing as well');
});

test('a hat goes over the outline of the item and over the border of the picture, and nothing of it is cut off', () => {
  // The part goes on behind the border, where the outline had room for it.
  const part = inside(110, 24, 40, 40);
  // The tool has room above the picture as well.
  const lower = ({ cover, ...rest }: Shape): Shape => ({ ...rest, cover: (x, y) => cover(x, y - 30) });
  const came = draw(W, H + 30, [...BODY, ...bow(BLUE), disc(110, 10, 22, RED)].map(lower));
  const made = graft(old, redrawn(came, 1.03), part)!;
  const more = made.height - H;
  assert.ok(made.width === W && more >= 12 && more <= 15, `${made.width} x ${made.height}: 12 px of the hat are above the border`);
  assert.deepEqual([pixel(made, 110, 5), pixel(made, 110, more + 12)], [[...RED, 255], [...RED, 255]]);
  assert.equal(pixel(made, 40, 3)[3], 0, 'beside it there is nothing');
  assert.deepEqual(pixel(made, 110, more + 45), [...BROWN, 255], 'below it the head goes on');
  const below = crop(made, { left: 0, top: more, right: W, bottom: made.height });
  assert.equal(apart(old, below, isOutside(part, 40)).most, 0);
});

test('turned by a few degrees and bent, it still meets the old one at the line, without a step or a second edge', () => {
  // Buttons all over it: the line runs between them, along the outline of the belly, and across the ring and the sash.
  const buttons = Array.from({ length: 80 }, (_, n) => [44 + (n % 8) * 19, 60 + Math.floor(n / 8) * 21] as const)
    .filter(([x, y]) => Math.hypot(x - 110, y - 90) < 56 || Math.hypot(x - 110, y - 190) < 74).map(([x, y]) => disc(x, y, 4, GREEN));
  const [plain, part] = [figure(...buttons), inside(160, 200, 40)];
  const wanted = figure(...buttons, disc(160, 200, 10, RED));
  for (const [what, turn, bend] of [['turned', 3, 0], ['turned the other way', -3, 0], ['bent', 0, 2], ['both', 2, 2]] as const) {
    const made = graft(plain, crooked(wanted, turn, bend), part)!;
    assert.ok(made, `${what}: it fits`);
    assert.equal(apart(plain, made, isOutside(part)).most, 0);
    // Around the new thing all is as before.
    const { mean } = apart(plain, made, (x, y) => { const far = Math.hypot(x - 160, y - 200); return far > 22 && far <= 40; });
    assert.ok(mean < 7.5, `${what}: ${mean.toFixed(1)} off beside the line`);
  }
});

test('when all of the item is outlined the new one is taken as it is', () => {
  const came = redrawn(draw(W, H, [box(30, 20, 190, 260, GREEN)]), 2);
  assert.ok(graft(old, came, inside(110, 140, 400, 9)) === came);
});

test('what is taken away inside of the part is gone', () => {
  const made = graft(old, redrawn(draw(W, H, [...BODY.slice(1), ...bow(BLUE)]), 1.04), inside(58, 28, 45, 9))!;
  assert.equal(pixel(made, 60, 22)[3], 0);
  assert.equal(pixel(old, 60, 22)[3], 255);
});

test('a picture that shows something else is refused, and so is one that shows the same thing in another way', () => {
  const others: [string, Pixels][] = [
    ['another thing', draw(W, H, [box(30, 20, 190, 260, GREEN), disc(110, 140, 30, RED)])],
    ['only the new thing', draw(W, H, bow(RED, 3))],
    ['another version of it', draw(W, H, [disc(70, 60, 26, BROWN), disc(150, 60, 26, BROWN), disc(110, 110, 70, BROWN), disc(110, 210, 65, BROWN), ...bow(RED)])],
    ['the same outline in other colours', draw(W, H, [...BODY.map((shape) => ({ ...shape, colour: shape.colour === BROWN ? GREEN : BLUE })), ...bow(RED)])],
    ['nothing', blank(W, H)],
  ];
  for (const [what, picture] of others) assert.ok(!graft(old, redrawn(picture, 1.1), NECK), what);
  assert.ok(!graft(old, redrawn(old, 1), inside(-90, -90, 40)), 'the part lies nowhere on it');
  assert.ok(!graft(old, redrawn(old, 1), draw(W - 20, H + 7, [disc(90, 130, 30, RED)])), 'the file of the part is one of another picture');
});

test('the line drawn with it is no reason to refuse it, and does not come along', () => {
  // Twice as wide as it was, for good measure.
  const line = 2 * lineOf(H);
  const around = (radius: number) => ring(110, 140, radius + line / 2 + 0.5, line, PINK);
  const made = graft(old, redrawn(figure(...bow(RED), around(42)), 1.02), NECK)!;
  // On a thin thing most of what is seen near the part is the line.
  const stick = (...more: Shape[]) => draw(W, H, [box(104, 12, 116, 268, BROWN), disc(110, 30, 18, GOLD), disc(110, 250, 14, GREEN), ...more]);
  const thin = graft(stick(), redrawn(stick(disc(110, 140, 14, RED), around(30)), 1.02), inside(110, 140, 30))!;
  assert.deepEqual([pixel(made, 92, 140), pixel(thin, 110, 140)], [[...RED, 255], [...RED, 255]]);
  for (const picture of [made, thin]) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [red, green, blue, alpha] = pixel(picture, x, y) as [number, number, number, number];
      // Fainter than that nobody sees it.
      assert.ok(alpha < 20 || !(red > 200 && green < 140 && green > 100 && blue > 140), `pink at ${x}, ${y}`);
    }
  }
});

test('the same three pictures always make the same one', () => {
  const came = redrawn(figure(...bow(RED)), 1.37, { sides: 1.01, tone: [1.05, -6] });
  assert.deepEqual(graft(old, came, NECK), graft(old, came, NECK));
});
