/**
 * Compares a picture that was drawn anew with the old one it lies on: whether both show the same, and how far their colours are apart. On small
 * copies, where it does not count that fur or wood was drawn in another way.
 */
import type { Pixels } from './pixels.ts';
import { fit, resize } from './resize.ts';

/** Longest side of the copies. */
const SMALL = 64;
/** Two pixels are compared where one of them covers at least this much, and their colours where both do. */
const [SEEN, SOLID] = [0.1, 0.5];
/** Two pixels that differ by no more than this, of 1, do not differ: fur is drawn in another way each time, and very bright colours lose a little. */
const FEW = 0.03;
/** A colour becomes at most so many times as strong, and at most this much brighter, of 255. */
const [GAIN, LIFT] = [1.25, 32];

/** What the new colours have to be multiplied with, and what has to be added, for red, green and blue. */
export type Tone = [gain: number, lift: number][];
export interface Alike {
  /** How much both differ, from 0 to 1: on the whole, and near the part that was asked for. */
  off: number;
  offNear: number;
  tone: Tone;
}

/**
 * `made`: as large as the old one, and lying on it. `says`: how much each pixel of that has to say, see findLie. Null when no pixel of the item has
 * anything to say.
 */
export function compare(old: Pixels, made: Pixels, says: Float32Array): Alike | null {
  const { width, height } = fit(old.width, old.height, SMALL);
  /** So many px of the old picture are one of its copy. */
  const px = { across: old.width / width, down: old.height / height };
  const one = resize(old, width, height);
  const other = resize(made, width, height);
  const counts = new Float32Array(width * height);
  for (let n = 0; n < counts.length; n++) counts[n] = leastIn(says, old.width, (n % width) * px.across, Math.floor(n / width) * px.down, px.across, px.down);
  const tone = toneOf(one, other, counts);
  const [a, b] = [flat(one), flat(other, tone)];
  let [sum, all, near, those] = [0, 0, 0, 0];
  for (let n = 0; n < counts.length; n++) {
    if (!counts[n] || Math.max(a[n * 4 + 3]!, b[n * 4 + 3]!) < SEEN) continue;
    const off = Math.max(0, least(a, b, n, width, height) - FEW, least(b, a, n, width, height) - FEW);
    sum += off; all++;
    near += off * counts[n]!; those += counts[n]!;
  }
  return all ? { off: sum / all, offNear: near / those, tone } : null;
}

/** The least that a pixel of the small copy is made of. */
function leastIn(says: Float32Array, width: number, left: number, top: number, wide: number, high: number): number {
  let low = 1;
  const [right, bottom] = [Math.min(width, Math.ceil(left + wide)), Math.min(says.length / width, Math.ceil(top + high))];
  for (let y = Math.floor(top); y < bottom; y++) for (let x = Math.floor(left); x < right; x++) low = Math.min(low, says[y * width + x]!);
  return low;
}

/** From 0 to 1, colours multiplied with alpha. */
function flat({ data }: Pixels, tone: Tone = [[1, 0], [1, 0], [1, 0]]): Float32Array {
  const made = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3]! / 255;
    for (let c = 0; c < 3; c++) made[i + c] = (alpha * (data[i + c]! * tone[c]![0] + tone[c]![1])) / 255;
    made[i + 3] = alpha;
  }
  return made;
}

/**
 * How much pixel n of one differs from the same pixel of the other, or from one beside that when it is more like it: a line that moved a little is
 * still the same line.
 */
function least(one: Float32Array, other: Float32Array, n: number, width: number, height: number): number {
  const [x, y] = [n % width, Math.floor(n / width)];
  let low = Infinity;
  for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++) {
    for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) {
      let off = 0;
      for (let c = 0; c < 4; c++) off += Math.abs(one[n * 4 + c]! - other[(v * width + u) * 4 + c]!);
      low = Math.min(low, off / 4);
    }
  }
  return low;
}

/** The straight line that leads best from the new colours to the old ones, for each of the three. Held back where a picture has too few colours to tell. */
function toneOf(old: Pixels, made: Pixels, counts: Float32Array): Tone {
  return [0, 1, 2].map((c): [number, number] => {
    let [gain, lift] = [1, 0];
    // The second time without what differs in more than the tone.
    for (const odd of [64, 24]) {
      let [n, x, y, xx, xy] = [0, 0, 0, 0, 0];
      for (let i = 0; i < counts.length; i++) {
        if (Math.min(old.data[i * 4 + 3]!, made.data[i * 4 + 3]!) < SOLID * 255) continue;
        const [from, to] = [made.data[i * 4 + c]!, old.data[i * 4 + c]!];
        const share = counts[i]! / (1 + ((from * gain + lift - to) / odd) ** 2);
        n += share; x += share * from; y += share * to; xx += share * from * from; xy += share * from * to;
      }
      if (!n) return [1, 0];
      const firm = 200 * n;
      gain = Math.min(GAIN, Math.max(1 / GAIN, (xy - (x * y) / n + firm) / (xx - (x * x) / n + firm)));
      lift = Math.min(LIFT, Math.max(-LIFT, (y - gain * x) / n));
    }
    return [gain, lift];
  });
}
