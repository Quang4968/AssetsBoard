/** Copies of a picture that are only there to see how another one lies on it: alpha and light, from large to tiny. */
import type { Pixels } from './pixels.ts';
import type { Along, Lie } from './resize.ts';
import { fit, resize } from './resize.ts';

/** Longest side of the largest copy. It is made half as large again and again, as long as TINY allows. */
const LARGE = 512;
export const TINY = 28;
/** Room around the old picture, as a share of its longest side: there a new one shows that reaches over it. */
const ROOM = 1 / 8;

/** Alpha, and light multiplied with alpha, both from 0 to 1. */
export interface View { width: number; height: number; alpha: Float32Array; light: Float32Array }
/** A copy of the old picture, where it lies on that one, and how much each of its pixels has to say. */
export interface Copy extends View { on: Lie; says: Float32Array }

/** Does the same for both sides. */
export const both = (along: (side: 'across' | 'down') => Along): Lie => ({ across: along('across'), down: along('down') });
export const smaller = (picture: Pixels, longest: number): Pixels => {
  const { width, height } = fit(picture.width, picture.height, longest);
  return resize(picture, width, height);
};

const blankView = (width: number, height: number): View => ({ width, height, alpha: new Float32Array(width * height), light: new Float32Array(width * height) });

/** With so many empty pixels around it. */
export function viewOf({ data, width, height }: Pixels, room: number): View {
  const view = blankView(width + 2 * room, height + 2 * room);
  for (let y = 0, i = 0; y < height; y++) {
    for (let n = (y + room) * view.width + room, end = n + width; n < end; n++, i += 4) {
      const alpha = data[i + 3]! / 255;
      view.alpha[n] = alpha;
      view.light[n] = (alpha * (0.3 * data[i]! + 0.59 * data[i + 1]! + 0.11 * data[i + 2]!)) / 255;
    }
  }
  return view;
}

/** The old picture, the largest copy first. `says`: for each of its own pixels, see findLie. */
export function copiesOf(old: Pixels, says: Float32Array): Copy[] {
  const large = smaller(old, LARGE);
  const longest = Math.max(large.width, large.height);
  const room = Math.ceil(ROOM * longest);
  const view = viewOf(large, room);
  const own = new Float32Array(view.alpha.length);
  // Beyond the border it goes on as it was at the border: where the part ends there, a new hat may reach over it.
  const at = (n: number, side: number, whole: number) => Math.min(whole - 1, Math.floor(((Math.min(Math.max(n - room, 0), side - 1) + 0.5) * whole) / side));
  for (let y = 0, i = 0; y < view.height; y++) {
    const row = at(y, large.height, old.height) * old.width;
    for (let x = 0; x < view.width; x++, i++) own[i] = says[row + at(x, large.width, old.width)]!;
  }
  const along = (step: number): Along => ({ step, start: -room * step });
  const copies: Copy[] = [{ ...view, says: own, on: { across: along(old.width / large.width), down: along(old.height / large.height) } }];
  for (let side = longest / 2; side >= TINY; side /= 2) {
    const last = copies.at(-1)!;
    copies.push({ ...half(last), says: least(last), on: both((way) => ({ step: 2 * last.on[way].step, start: last.on[way].start })) });
  }
  return copies;
}

/** Half as large, every pixel out of 4 x 4: what is finer than a pixel does not flicker. */
export function half(view: View): View {
  const made = blankView(Math.ceil(view.width / 2), Math.ceil(view.height / 2));
  const narrow = new Float32Array(made.width * view.height);
  for (const name of ['alpha', 'light'] as const) {
    for (let y = 0; y < view.height; y++) squeeze(view[name], y * view.width, 1, view.width, narrow, y * made.width);
    for (let x = 0; x < made.width; x++) squeeze(narrow, x, made.width, view.height, made[name], x);
  }
  return made;
}
/** One line of `count` values, each `step` behind the one before. */
function squeeze(from: Float32Array, start: number, step: number, count: number, to: Float32Array, at: number): void {
  const one = (n: number) => (n < 0 || n >= count ? 0 : from[start + n * step]!);
  for (let n = 0; n < count; n += 2, at += step) to[at] = (one(n - 1) + 3 * one(n) + 3 * one(n + 1) + one(n + 2)) / 8;
}
/** A pixel has as much to say as the least of those it is made of. */
function least({ width, height, says }: Copy): Float32Array {
  const made = new Float32Array(Math.ceil(width / 2) * Math.ceil(height / 2));
  for (let y = 0, i = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2, i++) {
      let low = 1;
      for (let v = Math.max(0, y - 1); v < Math.min(height, y + 3); v++) {
        for (let u = Math.max(0, x - 1); u < Math.min(width, x + 3); u++) low = Math.min(low, says[v * width + u]!);
      }
      made[i] = low;
    }
  }
  return made;
}

/** A view on other pixels that lie on it like this. Beyond its border it goes on as it is there: empty, since it has room around it. */
export function onto(view: View, { across, down }: Lie, width: number, height: number): View {
  const made = blankView(width, height);
  /** The pixel before a place, and how far on to the next one it is. */
  const between = (n: number, { step, start }: Along, side: number) => {
    const place = Math.min(Math.max((n + 0.5) * step + start - 0.5, 0), side - 1.001);
    return [Math.floor(place), place - Math.floor(place)] as const;
  };
  const columns = Array.from({ length: width }, (_, x) => between(x, across, view.width));
  const [lefts, shares] = [Int32Array.from(columns, ([left]) => left), Float32Array.from(columns, ([, share]) => share)];
  for (const name of ['alpha', 'light'] as const) {
    const [from, to] = [view[name], made[name]];
    for (let y = 0, i = 0; y < height; y++) {
      const [top, low] = between(y, down, view.height);
      for (let x = 0; x < width; x++, i++) {
        const n = top * view.width + lefts[x]!;
        const right = shares[x]!;
        to[i] = (from[n]! * (1 - right) + from[n + 1]! * right) * (1 - low) + (from[n + view.width]! * (1 - right) + from[n + view.width + 1]! * right) * low;
      }
    }
  }
  return made;
}
