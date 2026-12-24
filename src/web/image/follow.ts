/**
 * A picture that was drawn anew does not only lie elsewhere and in another size: it is turned by a degree or two, and bent here and there. Finds how far
 * each of its places is from where the old one has it, by what both show around the part: at the line both have to meet.
 */
import { finer, moved, type Bend } from './bend.ts';
import { copiesOf, half, viewOf, type Copy, type View } from './copies.ts';
import { solve, toneOf } from './lie.ts';
import type { Pixels } from './pixels.ts';
import { placed } from './resize.ts';

/** So many px around a pixel say together with it where it goes: a single line only tells how far it is across. */
const REACH = 1;
/** So often every copy is asked where all of it goes, and then where each pixel does. */
const [WHOLE, EACH] = [3, 4];
/** So often pixels settle with those beside them each time. More than 1: each moves on farther than it wanted to, so all are there sooner. */
const [TIMES, ON] = [30, 1.8];
/** A pixel that is off by so much, of 1, counts half: what was drawn in another way must not pull at the rest. */
const ODD = 0.2;
/** How much a pixel goes along with those beside it, against what it says itself. Where nothing is said, like inside of the part, it only follows them. */
const FIRM = 3e-3;
/** On a larger copy there is nothing more to find, bends are wide, and it alone would take longer than all others. */
const ENOUGH = 256;

/** Both are equally large, and lie on each other as well as two pictures can that are not bent. `says`: see findLie. */
export function findBend(old: Pixels, made: Pixels, says: Float32Array): Bend {
  const copies = copiesOf(old, says).slice(Math.max(old.width, old.height) > ENOUGH ? 1 : 0);
  const [large] = copies as [Copy];
  const views = [viewOf(placed(made, large.on, large.width, large.height), 0)];
  while (views.length < copies.length) views.push(half(views.at(-1)!));
  const last = copies.length - 1;
  const { width, height } = copies[last]!;
  let bend: Bend = { right: new Float32Array(width * height), low: new Float32Array(width * height) };
  const slope: Slope = [0, 0, 0, 0];
  /** What was found on one copy, on another one. */
  const carry = (from: number, to: number) => {
    if (from !== to) bend = finer(bend, copies[from]!, copies[to]!.width, copies[to]!.height, 2 ** (to - from), 0);
  };
  const said = (n: number) => ask(copies[n]!, moved(views[n]!, bend));
  // First what all of it does together, from the tiny copy up. Inside of the part, where nobody can be asked, that tells most.
  for (let n = last; n >= 0; n--) {
    carry(Math.min(n + 1, last), n);
    for (let round = 0; round < WHOLE; round++) for (const [k, more] of lean(bend, copies[n]!, said(n)).entries()) slope[k]! += more;
  }
  carry(0, last);
  for (let n = last; n >= 0; n--) {
    carry(Math.min(n + 1, last), n);
    for (let round = 0; round < EACH; round++) follow(bend, copies[n]!, said(n), slope);
  }
  const { step, start } = large.on.across;
  return finer(bend, large, old.width, old.height, 1 / step, -start / step);
}

/** What the pixels say: how much it matters that they go right or down (xx, xy, yy), and which way they want to go (xo, yo). */
interface Said { xx: Float32Array; xy: Float32Array; yy: Float32Array; xo: Float32Array; yo: Float32Array }

/** Where alpha or light change from one pixel to the next, the difference to the old picture tells how far it is to go there. */
function ask(copy: Copy, now: View): Said {
  const { width, height, says } = copy;
  const [gain, lift] = toneOf(copy, now);
  const none = () => new Float32Array(says.length);
  const [xx, xy, yy, xo, yo] = [none(), none(), none(), none(), none()];
  const { alpha, light } = now;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1, i = y * width + 1; x < width - 1; x++, i++) {
      if (!says[i]) continue;
      const [alphaX, alphaY] = [(alpha[i + 1]! - alpha[i - 1]!) / 2, (alpha[i + width]! - alpha[i - width]!) / 2];
      const lightX = (gain * (light[i + 1]! - light[i - 1]!)) / 2 + lift * alphaX;
      const lightY = (gain * (light[i + width]! - light[i - width]!)) / 2 + lift * alphaY;
      const byAlpha = alpha[i]! - copy.alpha[i]!;
      const byLight = gain * light[i]! + lift * alpha[i]! - copy.light[i]!;
      const counts = 1 / (1 + (byAlpha * byAlpha + byLight * byLight) / (ODD * ODD));
      xx[i] = counts * (alphaX * alphaX + lightX * lightX);
      xy[i] = counts * (alphaX * alphaY + lightX * lightY);
      yy[i] = counts * (alphaY * alphaY + lightY * lightY);
      xo[i] = counts * (alphaX * byAlpha + lightX * byLight);
      yo[i] = counts * (alphaY * byAlpha + lightY * byLight);
    }
  }
  return { xx, xy, yy, xo, yo };
}

/** By how much the way to the right, and the way down, change from one pixel to the next one beside it and below. */
type Slope = [number, number, number, number];

/** All of the picture turns, leans and stretches the way that suits its pixels best. Those near the part have most to say. */
function lean({ right, low }: Bend, { width, height, says }: Copy, { xx, xy, yy, xo, yo }: Said): Slope {
  const pull = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
  const want = new Array<number>(6).fill(0);
  const at = [1, 0, 0];
  const each = (run: (i: number) => void) => {
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) { at[1] = (2 * x + 1) / width - 1; at[2] = (2 * y + 1) / height - 1; run(i); }
  };
  each((i) => {
    if (!xx[i] && !yy[i]) return;
    for (let r = 0; r < 3; r++) {
      const counts = says[i]! * at[r]!;
      want[r]! -= counts * xo[i]!;
      want[r + 3]! -= counts * yo[i]!;
      for (let c = 0; c < 3; c++) {
        const share = counts * at[c]!;
        pull[r]![c]! += share * xx[i]!; pull[r]![c + 3]! += share * xy[i]!; pull[r + 3]![c]! += share * xy[i]!; pull[r + 3]![c + 3]! += share * yy[i]!;
      }
    }
  });
  // Held back a little: a picture without upright edges says nothing about left and right.
  const firm = 1e-3 * (pull[0]![0]! + pull[3]![3]!) + 1e-9;
  const rows = pull.map((row, r) => row.map((value, n) => value + (n === r ? firm : 0)));
  const [a, b, c, d, e, f] = solve(rows, want) as [number, number, number, number, number, number];
  each((i) => { right[i]! += a + b * at[1]! + c * at[2]!; low[i]! += d + e * at[1]! + f * at[2]!; });
  return [(2 * b) / width, (2 * c) / height, (2 * e) / width, (2 * f) / height];
}

/** Then every pixel goes where it wants to, as far as those beside it go along. */
function follow(bend: Bend, { width, height }: Copy, { xx, xy, yy, xo, yo }: Said, slope: Slope): void {
  for (const sum of [xx, xy, yy, xo, yo]) spread(sum, width, height);
  // What each pixel wants, seen from where it is now.
  for (let i = 0; i < xx.length; i++) {
    xo[i]! -= xx[i]! * bend.right[i]! + xy[i]! * bend.low[i]!;
    yo[i]! -= xy[i]! * bend.right[i]! + yy[i]! * bend.low[i]!;
  }
  const { right, low } = bend;
  /** The pixels before and behind this one. Beyond the border all goes on as the whole picture does. */
  const beside = (values: Float32Array, i: number, step: number, hasOne: boolean, hasOther: boolean, more: number) =>
    (hasOne ? values[i - step]! : values[i]! - more) + (hasOther ? values[i + step]! : values[i]! + more);
  for (let time = 0; time < TIMES; time++) {
    for (let y = 0, i = 0; y < height; y++) {
      const [isBelow, isAbove] = [y > 0, y < height - 1];
      for (let x = 0; x < width; x++, i++) {
        const [isBehind, isBefore] = [x > 0, x < width - 1];
        const u = FIRM * (beside(right, i, 1, isBehind, isBefore, slope[0]) + beside(right, i, width, isBelow, isAbove, slope[1]));
        const v = FIRM * (beside(low, i, 1, isBehind, isBefore, slope[2]) + beside(low, i, width, isBelow, isAbove, slope[3]));
        const [a, b, c] = [xx[i]! + 4 * FIRM, xy[i]!, yy[i]! + 4 * FIRM];
        right[i]! += ON * ((u - xo[i]! - b * low[i]!) / a - right[i]!);
        low[i]! += ON * ((v - yo[i]! - b * right[i]!) / c - low[i]!);
      }
    }
  }
}

/** Every value becomes the mean of those around it, twice, so that near ones count more. */
function spread(values: Float32Array, width: number, height: number): void {
  const line = new Float32Array(Math.max(width, height));
  const along = (start: number, step: number, count: number) => {
    let sum = 0;
    for (let n = 0; n < count; n++) line[n] = values[start + n * step]!;
    for (let n = 0; n < Math.min(REACH, count); n++) sum += line[n]!;
    for (let n = 0; n < count; n++) {
      if (n + REACH < count) sum += line[n + REACH]!;
      if (n - REACH > 0) sum -= line[n - REACH - 1]!;
      values[start + n * step] = sum / (2 * REACH + 1);
    }
  };
  for (let twice = 0; twice < 2; twice++) {
    for (let y = 0; y < height; y++) along(y * width, 1, width);
    for (let x = 0; x < width; x++) along(x, width, height);
  }
}
