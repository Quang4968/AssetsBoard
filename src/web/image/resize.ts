/** Changes the size of pictures. Only plain arithmetic, so the same picture always gives the same pixels. */
import type { Pixels } from './pixels.ts';
import { blank } from './pixels.ts';

/** A width and height with the longest side at most `longest`. Never larger than before. */
export function fit(width: number, height: number, longest: number): { width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Catmull-Rom: sharp, and without the second ripple that would leave a faint ring around an item. */
export function cubic(x: number): number {
  const t = Math.abs(x);
  if (t < 1) return (1.5 * t - 2.5) * t * t + 1;
  return t < 2 ? ((-0.5 * t + 2.5) * t - 4) * t + 2 : 0;
}

/** Along one side: place n of a picture is place n * step + start of another one. Places count from the corner, the middle of the first pixel is 0.5. */
export interface Along { step: number; start: number }
/** How a picture lies on another one. */
export interface Lie { across: Along; down: Along }

/** For every new pixel: the first old pixel it takes from and the share of each. The filter is as wide as the step, so no old pixel is skipped. */
function shares(from: number, to: number, { step, start }: Along): { first: Int32Array; count: number; share: Float64Array } {
  const wide = Math.max(1, step);
  const count = Math.ceil(4 * wide) + 1;
  const first = new Int32Array(to);
  const share = new Float64Array(to * count);
  for (let n = 0; n < to; n++) {
    const centre = (n + 0.5) * step + start - 0.5;
    first[n] = Math.ceil(centre - 2 * wide);
    let sum = 0;
    for (let t = 0; t < count; t++) {
      const at = first[n]! + t;
      sum += share[n * count + t] = at < 0 || at >= from ? 0 : cubic((at - centre) / wide);
    }
    // Far outside there is nothing to take from.
    if (sum) for (let t = 0; t < count; t++) share[n * count + t]! /= sum;
  }
  return { first, count, share };
}

export function resize(picture: Pixels, width: number, height: number): Pixels {
  if (width === picture.width && height === picture.height) return picture;
  return placed(picture, { across: { step: picture.width / width, start: 0 }, down: { step: picture.height / height, start: 0 } }, width, height);
}

/**
 * A picture on new pixels that lie on it like this. What is outside of it stays empty. Works on colours multiplied with alpha: what lies under an
 * empty pixel never shows up as a fringe.
 */
export function placed(picture: Pixels, lie: Lie, width: number, height: number): Pixels {
  const made = blank(width, height);
  const across = shares(picture.width, width, lie.across);
  const down = shares(picture.height, height, lie.down);
  const source = new Float64Array(picture.width * 4);
  // Rows already made narrow, only as many as one new row needs.
  const narrow = Array.from({ length: down.count }, () => new Float64Array(width * 4));
  let ready = 0;
  const line = new Float64Array(width * 4);
  for (let y = 0; y < height; y++) {
    const first = down.first[y]!;
    for (; ready < Math.min(first + down.count, picture.height); ready++) {
      multiply(picture, ready, source);
      squeeze(source, across, narrow[ready % down.count]!);
    }
    line.fill(0);
    for (let t = 0; t < down.count; t++) {
      const share = down.share[y * down.count + t]!;
      if (!share) continue;
      const row = narrow[(first + t) % down.count]!;
      for (let i = 0; i < line.length; i++) line[i]! += row[i]! * share;
    }
    divide(line, made.data, y * width * 4);
  }
  return made;
}

function multiply({ data, width }: Pixels, row: number, into: Float64Array): void {
  for (let i = row * width * 4, n = 0; n < into.length; i += 4, n += 4) {
    const alpha = data[i + 3]!;
    into[n] = data[i]! * alpha; into[n + 1] = data[i + 1]! * alpha; into[n + 2] = data[i + 2]! * alpha; into[n + 3] = alpha;
  }
}

function squeeze(source: Float64Array, { first, count, share }: ReturnType<typeof shares>, into: Float64Array): void {
  for (let n = 0; n < first.length; n++) {
    let [red, green, blue, alpha] = [0, 0, 0, 0];
    for (let t = 0, i = first[n]! * 4; t < count; t++, i += 4) {
      const part = share[n * count + t]!;
      if (!part) continue;
      red += source[i]! * part; green += source[i + 1]! * part; blue += source[i + 2]! * part; alpha += source[i + 3]! * part;
    }
    into[n * 4] = red; into[n * 4 + 1] = green; into[n * 4 + 2] = blue; into[n * 4 + 3] = alpha;
  }
}

function divide(line: Float64Array, data: Uint8ClampedArray, at: number): void {
  for (let i = 0; i < line.length; i += 4) {
    const alpha = line[i + 3]!;
    if (alpha < 0.5) continue;
    data[at + i] = line[i]! / alpha; data[at + i + 1] = line[i + 1]! / alpha; data[at + i + 2] = line[i + 2]! / alpha; data[at + i + 3] = alpha;
  }
}
