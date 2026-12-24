/**
 * Turns, flips and scales pictures. Only plain arithmetic, so the same picture always gives the same pixels. Colours are multiplied with alpha
 * meanwhile: what lies under an empty pixel never comes up as a dark edge.
 */
import type { Frame, Pixels } from '../../shared/types.ts';
import { blank } from '../image/pixels.ts';
import { cubic, resize } from '../image/resize.ts';
import type { Mask, Piece, Point } from './look.ts';

/** How a thing stands, all of it around its middle: it is flipped, then scaled, then turned. */
export type Pose = Pick<Piece, 'scale' | 'turn' | 'isFlippedX' | 'isFlippedY'>;
export const UPRIGHT: Pose = { scale: 1, turn: 0, isFlippedX: false, isFlippedY: false };
/** A picture, and how much of each of its pixels is chosen. */
export interface Part { picture: Pixels; mask: Mask | null }
export type Size = Pick<Pixels, 'width' | 'height'>;

/** At right angles, and as large as before, every pixel only goes to another place. */
export const isExact = ({ scale, turn }: Pose): boolean => scale === 1 && turn % 90 === 0;

/** Cosine and sine. Exact at right angles, so that a pixel comes to lie on a pixel. */
function direction(degrees: number): readonly [number, number] {
  const quarters = degrees / 90;
  if (Number.isInteger(quarters)) return ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[quarters & 3]!;
  const angle = (degrees * Math.PI) / 180;
  return [Math.cos(angle), Math.sin(angle)];
}

/** Where a point goes. Both are counted from the middle. */
export function moved({ x, y }: Point, { scale, turn, isFlippedX, isFlippedY }: Pose): Point {
  const [cos, sin] = direction(turn);
  const [u, v] = [isFlippedX ? -x : x, isFlippedY ? -y : y];
  return { x: (u * cos - v * sin) * scale, y: (u * sin + v * cos) * scale };
}

/** The smallest sheet that holds a thing of this size after that. */
export function room({ width, height }: Size, { scale, turn }: Pose): Size {
  const [cos, sin] = direction(turn).map(Math.abs) as [number, number];
  return { width: Math.ceil((width * cos + height * sin) * scale), height: Math.ceil((width * sin + height * cos) * scale) };
}

/** The part in its new pose, on a sheet of this size with its middle in the middle. `only`: just so much of the sheet is made. */
export function warp(part: Part, pose: Pose, size: Size, only: Frame = { left: 0, top: 0, right: size.width, bottom: size.height }): Part {
  // Made smaller first, with a filter as wide as the step: edges get no stairs, and no thin line gets lost. Then it only has to be turned.
  if (pose.scale < 1) return warp(smaller(part, pose.scale), { ...pose, scale: 1 }, size, only);
  return (isExact(pose) ? carried : mixed)(part, only, steps(part.picture, pose, size));
}

function smaller({ picture, mask }: Part, scale: number): Part {
  // Shorter by as much at both ends, so that the middle stays where it is while a hand has the slider.
  const sideOf = (was: number) => Math.max(2 - (was % 2), was - 2 * Math.round((was * (1 - scale)) / 2));
  const [width, height] = [sideOf(picture.width), sideOf(picture.height)];
  if (!mask) return { picture: resize(picture, width, height), mask };
  // A mask is a picture with nothing but alpha.
  const shape = blank(mask.width, mask.height);
  for (let i = 0; i < mask.data.length; i++) shape.data[i * 4 + 3] = mask.data[i]!;
  const small = resize(shape, width, height);
  const made: Mask = { data: new Uint8ClampedArray(width * height), width, height };
  for (let i = 0; i < made.data.length; i++) made.data[i] = small.data[i * 4 + 3]!;
  return { picture: resize(picture, width, height), mask: made };
}

/** Where on the old picture the first pixel of a new one is taken from, and how far the next one to the right and the next one below lie from there. */
type Steps = ReturnType<typeof steps>;
function steps({ width, height }: Size, { scale, turn, isFlippedX, isFlippedY }: Pose, to: Size) {
  const [cos, sin] = direction(turn);
  const [across, down] = [(isFlippedX ? -1 : 1) / scale, (isFlippedY ? -1 : 1) / scale];
  const [x, y] = [0.5 - to.width / 2, 0.5 - to.height / 2];
  return {
    u: width / 2 + (x * cos + y * sin) * across, v: height / 2 + (y * cos - x * sin) * down,
    right: { u: cos * across, v: -sin * down }, below: { u: sin * across, v: cos * down },
  };
}

function carried({ picture, mask }: Part, { left, top, right: end, bottom }: Frame, { u, v, right, below }: Steps): Part {
  const { width, height } = picture;
  const made = blank(end - left, bottom - top);
  const cover = mask && new Uint8ClampedArray(made.width * made.height);
  const from = new Uint32Array(picture.data.buffer, picture.data.byteOffset, width * height);
  const to = new Uint32Array(made.data.buffer);
  for (let y = top, at = 0; y < bottom; y++) {
    for (let x = left; x < end; x++, at++) {
      const [column, row] = [Math.floor(u + x * right.u + y * below.u), Math.floor(v + x * right.v + y * below.v)];
      if (column < 0 || row < 0 || column >= width || row >= height) continue;
      to[at] = from[row * width + column]!;
      if (cover) cover[at] = mask!.data[row * width + column]!;
    }
  }
  return { picture: made, mask: cover && { ...made, data: cover } };
}

// ---------------------------------------------------------------- mixing

/** Empty pixels on every side, so that the pixels around any point of the picture can be asked for. */
const AIR = 3;
/** With AIR around it. The colours are multiplied with alpha. */
function spread({ data, width, height }: Pixels): Float32Array {
  const wide = width + 2 * AIR;
  const colours = new Float32Array(wide * (height + 2 * AIR) * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let at = ((y + AIR) * wide + AIR) * 4, end = at + width * 4; at < end; at += 4, i += 4) {
      const alpha = data[i + 3]!;
      const share = alpha / 255;
      colours[at] = data[i]! * share; colours[at + 1] = data[i + 1]! * share; colours[at + 2] = data[i + 2]! * share; colours[at + 3] = alpha;
    }
  }
  return colours;
}
function spreadMask({ data, width, height }: Mask): Float32Array {
  const wide = width + 2 * AIR;
  const cover = new Float32Array(wide * (height + 2 * AIR));
  for (let y = 0; y < height; y++) cover.set(data.subarray(y * width, (y + 1) * width), (y + AIR) * wide + AIR);
  return cover;
}

/** A new pixel lies at one of so many places between two old ones. */
const PLACES = 256;
/** For every place the shares of the four old pixels around it. */
const SHARES = Float32Array.from({ length: (PLACES + 1) * 4 }, (_, n) => cubic(Math.floor(n / 4) / PLACES + 1 - (n % 4)));

/** Every new pixel is mixed from the sixteen old ones around the place it comes from. This runs for each of them while a hand waits: no lists are made. */
function mixed({ picture, mask }: Part, { left, top, right: end, bottom }: Frame, { u, v, right, below }: Steps): Part {
  const { width, height } = picture;
  const [colours, cover] = [spread(picture), mask && spreadMask(mask)];
  const wide = width + 2 * AIR;
  const made = blank(end - left, bottom - top);
  const { data } = made;
  const chosen = cover && new Uint8ClampedArray(made.width * made.height);
  for (let y = top, at = 0; y < bottom; y++) {
    for (let x = left; x < end; x++, at++) {
      const across = u + x * right.u + y * below.u - 0.5;
      const down = v + x * right.v + y * below.v - 0.5;
      if (across <= -2 || down <= -2 || across >= width + 1 || down >= height + 1) continue;
      const column = Math.floor(across);
      const row = Math.floor(down);
      const first = (row - 1 + AIR) * wide + column - 1 + AIR;
      const near = (first + wide + 1) * 4 + 3;
      // With nothing next to it there is nothing to see: pixels farther away give next to nothing.
      if (!cover && !colours[near] && !colours[near + 4] && !colours[near + wide * 4] && !colours[near + wide * 4 + 4]) continue;
      const p = ((across - column) * PLACES + 0.5 | 0) * 4;
      const q = ((down - row) * PLACES + 0.5 | 0) * 4;
      const a = SHARES[p]!; const b = SHARES[p + 1]!; const c = SHARES[p + 2]!; const d = SHARES[p + 3]!;
      let red = 0; let green = 0; let blue = 0; let alpha = 0; let part = 0;
      for (let n = 0, i = first * 4; n < 4; n++, i += wide * 4) {
        const share = SHARES[q + n]!;
        red += (colours[i]! * a + colours[i + 4]! * b + colours[i + 8]! * c + colours[i + 12]! * d) * share;
        green += (colours[i + 1]! * a + colours[i + 5]! * b + colours[i + 9]! * c + colours[i + 13]! * d) * share;
        blue += (colours[i + 2]! * a + colours[i + 6]! * b + colours[i + 10]! * c + colours[i + 14]! * d) * share;
        alpha += (colours[i + 3]! * a + colours[i + 7]! * b + colours[i + 11]! * c + colours[i + 15]! * d) * share;
      }
      if (cover) {
        for (let n = 0, i = first; n < 4; n++, i += wide) part += (cover[i]! * a + cover[i + 1]! * b + cover[i + 2]! * c + cover[i + 3]! * d) * SHARES[q + n]!;
        chosen![at] = part;
      }
      if (alpha < 0.5) continue;
      const back = 255 / alpha;
      data[at * 4] = red * back; data[at * 4 + 1] = green * back; data[at * 4 + 2] = blue * back; data[at * 4 + 3] = alpha;
    }
  }
  return { picture: made, mask: chosen && { ...made, data: chosen } };
}
