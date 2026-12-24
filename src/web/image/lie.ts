/**
 * Finds how a picture that was drawn anew lies on the one it was made from: how much larger it is and how far away. First on tiny copies of both, then
 * on larger ones.
 */
import { both, copiesOf, half, onto, smaller, TINY, viewOf, type Copy, type View } from './copies.ts';
import type { Pixels } from './pixels.ts';
import { bounds } from './pixels.ts';
import type { Along, Lie } from './resize.ts';
import { resize } from './resize.ts';

/** The sizes that are tried at first, each so much larger than the one before. They begin below what width and height tell, and end above. */
const [NEXT, BELOW, ABOVE] = [1.05, 0.75, 1.35];
/** So many of the best first guesses get a closer look. */
const GUESSES = 4;
/** So often every copy is asked at most, and a step shorter than this, in px, is the last one. */
const [ROUNDS, SHORT] = [10, 0.004];
/** A pixel that is off by so much, of 1, counts half: what was drawn in another way must not pull at the rest. */
const ODD = 0.12;
/** A guess that wants to become so many times larger or smaller was none. */
const ASTRAY = 1.25;

interface Found { lie: Lie; error: number }

/**
 * Places of the old picture become places of the new one. `says`: how much each pixel of the old one has to say, from 0 to 1. Null when both have
 * nothing in common.
 */
export function findLie(old: Pixels, made: Pixels, says: Float32Array): Lie | null {
  const copies = copiesOf(old, says);
  const small = smaller(made, 6 * TINY);
  const tried = guesses(old, made, small, copies.at(-1)!).map((lie) => nearer(copies.slice(-2), made, small, lie));
  const best = tried.reduce<Found | null>((one, other) => (one && one.error <= other.error ? one : other), null);
  const found = best && best.error < Infinity ? nearer(copies, made, made, best.lie) : null;
  return found && found.error < Infinity ? found.lie : null;
}

/** One after the other, and the way back. */
const then = (first: Along, second: Along): Along => ({ step: first.step * second.step, start: first.start * second.step + second.start });
const back = ({ step, start }: Along): Along => ({ step: 1 / step, start: -start / step });

// ---------------------------------------------------------------- first guesses

/** Lays the new picture over the tiny old one in every size, wherever it can be, and takes the best few. `small`: a copy of `made`. */
function guesses(old: Pixels, made: Pixels, small: Pixels, tiny: Copy): Lie[] {
  const [a, b] = [bounds(old), bounds(made)];
  if (!a || !b) return [];
  const [less, more] = [(b.right - b.left) / (a.right - a.left), (b.bottom - b.top) / (a.bottom - a.top)].sort((one, other) => one - other) as [number, number];
  const found: { price: number; lie: Lie }[] = [];
  for (let step = less * BELOW; step < more * ABOVE; step *= NEXT) {
    const width = Math.max(1, Math.round(made.width / (step * tiny.on.across.step)));
    const height = Math.max(1, Math.round(made.height / (step * tiny.on.down.step)));
    // So large that most of it would lie outside.
    if (width > 1.5 * tiny.width || height > 1.5 * tiny.height) continue;
    const { price, x, y } = cheapest(tiny, viewOf(resize(small, width, height), 0));
    const on = { across: { step: made.width / width, start: (-x * made.width) / width }, down: { step: made.height / height, start: (-y * made.height) / height } };
    found.push({ price, lie: both((way) => then(back(tiny.on[way]), on[way])) });
  }
  return found.sort((one, other) => one.price - other.price).slice(0, GUESSES).map(({ lie }) => lie);
}

/** Where on the tiny old picture a view of the new one differs least from it. */
function cheapest(tiny: Copy, view: View): { price: number; x: number; y: number } {
  const reach = Math.ceil(Math.max(tiny.width, tiny.height) / 5);
  const [left, top] = [Math.round((tiny.width - view.width) / 2), Math.round((tiny.height - view.height) / 2)];
  let best = { price: Infinity, x: left, y: top };
  for (let y = top - reach; y <= top + reach; y++) {
    for (let x = left - reach; x <= left + reach; x++) {
      const price = priceOf(tiny, view, x, y, best.price);
      if (price < best.price) best = { price, x, y };
    }
  }
  return best;
}
/** How much both differ with the corner of the view at this pixel. Stops as soon as it is more than `most`. */
function priceOf(tiny: Copy, view: View, left: number, top: number, most: number): number {
  let price = 0;
  for (let y = 0, i = 0; y < tiny.height && price < most; y++) {
    const isRow = y >= top && y - top < view.height;
    const row = (y - top) * view.width - left;
    for (let x = 0; x < tiny.width; x++, i++) {
      const isThere = isRow && x >= left && x - left < view.width;
      const alpha = tiny.alpha[i]! - (isThere ? view.alpha[row + x]! : 0);
      const light = tiny.light[i]! - (isThere ? view.light[row + x]! : 0);
      price += tiny.says[i]! * (alpha * alpha + light * light);
    }
  }
  return price;
}

// ---------------------------------------------------------------- nearer and nearer

/** Moves the new picture until it differs least from the old one, on each copy from the smallest up. `from`: `made` itself or a copy of it. */
function nearer(copies: Copy[], made: Pixels, from: Pixels, lie: Lie): Found {
  const [{ on: first }] = copies as [Copy];
  // As large as the old one is there, with enough room for what the smallest copy makes of it.
  const width = Math.max(1, Math.round(made.width / (first.across.step * lie.across.step)));
  const height = Math.max(1, Math.round(made.height / (first.down.step * lie.down.step)));
  const room = 2 ** copies.length;
  const views = [viewOf(resize(from, width, height), room)];
  while (views.length < copies.length) views.push(half(views.at(-1)!));
  let found: Found = { lie, error: Infinity };
  for (let n = copies.length - 1; n >= 0; n--) {
    const { on } = copies[n]!;
    const start = room / 2 ** n;
    const to = { across: { step: width / made.width / 2 ** n, start }, down: { step: height / made.height / 2 ** n, start } };
    const { lie: here, error } = settled(copies[n]!, views[n]!, both((way) => then(then(on[way], found.lie[way]), to[way])));
    if (error === Infinity) return { lie, error };
    found = { error, lie: both((way) => then(then(back(on[way]), here[way]), back(to[way]))) };
  }
  return found;
}

/** On one copy: every pixel says which way it wants the new picture to go. It goes there, and they are asked again. */
function settled(copy: Copy, view: View, begin: Lie): Found {
  let lie = begin;
  let error = Infinity;
  for (let round = 0; round < ROUNDS; round++) {
    const { move, off } = askAll(copy, onto(view, lie, copy.width, copy.height));
    error = off;
    const [wider, right, taller, lower] = move as [number, number, number, number];
    const by = { across: { step: 1 + (2 * wider) / copy.width, start: right - wider }, down: { step: 1 + (2 * taller) / copy.height, start: lower - taller } };
    lie = both((way) => then(by[way], lie[way]));
    // At first both were equally large.
    if (![lie.across.step, lie.down.step].every((step) => step > 1 / ASTRAY && step < ASTRAY)) return { lie: begin, error: Infinity };
    if (Math.max(...move.map(Math.abs)) < SHORT) break;
  }
  return { lie, error };
}

/**
 * `move`: so many px the new picture has to become wider at its sides and go to the right, become taller and go down. `off`: how much both differ, from 0 to 1.
 * Where alpha or light change from one pixel to the next, the difference to the old picture tells how far it is to go there: this is the way that suits
 * all of them best.
 */
function askAll(copy: Copy, made: View): { move: number[]; off: number } {
  const { width, height, says } = copy;
  const [gain, lift] = toneOf(copy, made);
  const pull = new Float64Array(16);
  const want = new Float64Array(4);
  const way = new Float64Array(4);
  const hear = (counts: number, off: number, right: number, low: number, x: number, y: number) => {
    way[0] = right * x; way[1] = right; way[2] = low * y; way[3] = low;
    for (let r = 0; r < 4; r++) {
      want[r]! -= counts * way[r]! * off;
      for (let c = 0; c < 4; c++) pull[r * 4 + c]! += counts * way[r]! * way[c]!;
    }
  };
  let [off, all] = [0, 0];
  const { alpha, light } = made;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1, i = y * width + 1; x < width - 1; x++, i++) {
      if (!says[i]) continue;
      all += says[i]!;
      const [alphaX, alphaY] = [(alpha[i + 1]! - alpha[i - 1]!) / 2, (alpha[i + width]! - alpha[i - width]!) / 2];
      if (!alpha[i] && !copy.alpha[i] && !alphaX && !alphaY) continue;
      const byAlpha = alpha[i]! - copy.alpha[i]!;
      const byLight = gain * light[i]! + lift * alpha[i]! - copy.light[i]!;
      const odd = (byAlpha * byAlpha + byLight * byLight) / (ODD * ODD);
      const counts = says[i]! / (1 + odd);
      off += says[i]! * Math.min(odd, 1);
      const [u, v] = [(2 * x + 1) / width - 1, (2 * y + 1) / height - 1];
      hear(counts, byAlpha, alphaX, alphaY, u, v);
      const [lightX, lightY] = [(light[i + 1]! - light[i - 1]!) / 2, (light[i + width]! - light[i - width]!) / 2];
      hear(counts, byLight, gain * lightX + lift * alphaX, gain * lightY + lift * alphaY, u, v);
    }
  }
  // Held back a little: a picture without upright edges says nothing about left and right.
  const firm = 1e-3 * (pull[5]! + pull[15]!) + 1e-9;
  const rows = [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => pull[r * 4 + c]! + (r === c ? firm : 0)));
  return { move: solve(rows, [...want]), off: all ? off / all : Infinity };
}

/** How the light of the new picture becomes that of the old one: so many times it, and so much more. A brighter or darker drawing is no reason to move. */
export function toneOf({ says, ...old }: Copy, made: View): [gain: number, lift: number] {
  let [ll, la, aa, lo, ao] = [0, 0, 0, 0, 0];
  for (let i = 0; i < says.length; i++) {
    if (!says[i] || made.alpha[i]! < 0.5 || old.alpha[i]! < 0.5) continue;
    const [light, alpha, to] = [made.light[i]!, made.alpha[i]!, old.light[i]!];
    const counts = says[i]! / (1 + ((light - to) / ODD) ** 2);
    ll += counts * light * light; la += counts * light * alpha; aa += counts * alpha * alpha; lo += counts * light * to; ao += counts * alpha * to;
  }
  // Held back too: a picture in one tone tells only one of the two.
  const firm = 0.02 * aa + 1e-9;
  const [gain, lift] = solve([[ll + firm, la], [la, aa + firm]], [lo + firm, ao]) as [number, number];
  return [Math.min(Math.max(gain, 0.6), 1.6), Math.min(Math.max(lift, -0.3), 0.3)];
}

/** Solves as many equations as there are unknowns. */
export function solve(rows: number[][], right: number[]): number[] {
  const all = rows.map((row, n) => [...row, right[n]!]);
  for (const [n, row] of all.entries()) {
    for (const other of all) {
      if (other === row) continue;
      const share = other[n]! / row[n]!;
      for (let c = n; c < row.length; c++) other[c]! -= share * row[c]!;
    }
  }
  return all.map((row, n) => row.at(-1)! / row[n]!);
}
