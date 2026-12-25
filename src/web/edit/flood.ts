/** What the wand finds: everything that looks like the place it was put on. */
import type { Pixels } from '../../shared/types.ts';
import { lightOf } from './colour.ts';
import type { Mask, Point, Seed } from './look.ts';
import { bodyOf, byWand, joined, maskOf, softened } from './mask.ts';

/** With less alpha than this there is nothing to see at a pixel. */
const FAINT = 24;
/**
 * With each step of the tolerance so much another colour is still alike, and so much lighter or darker. The folds and shadows of one cloth
 * differ in their light, two things lie apart in their colour. Tried out on pictures of the game.
 */
const [COLOUR, LIGHT] = [1.07, 2.9];
/** So many px deep a crack is closed, and what was left out all by itself. */
const DEEP = 3;

export interface How {
  /** How much another colour still belongs to it, 2 to 90. */
  tolerance: number;
  /** Only what hangs together with the place, not what looks like it elsewhere. */
  isNear: boolean;
}

export function isNothing({ data, width, height }: Pixels, { x, y }: Point): boolean {
  return x < 0 || y < 0 || x >= width || y >= height || data[(Math.floor(y) * width + Math.floor(x)) * 4 + 3]! < FAINT;
}

/** Marks every pixel that one gets to from these, over the four sides of pixels that are open. */
function reached(open: Uint8Array, width: number, from: Iterable<number>): Uint8Array {
  const found = new Uint8Array(open.length);
  const waiting = [...from];
  while (waiting.length) {
    const at = waiting.pop()!;
    if (!open[at] || found[at]) continue;
    // A whole stretch of the row at once, then what is open above and below it.
    const row = at - (at % width);
    let [left, right] = [at, at];
    while (left > row && open[left - 1]) left--;
    while (right < row + width - 1 && open[right + 1]) right++;
    found.fill(1, left, right + 1);
    for (const by of [-width, width]) {
      if (left + by < 0 || left + by >= open.length) continue;
      for (let i = left + by, isOpen = false; i <= right + by; i++) {
        const goesOn = open[i] === 1 && !found[i];
        if (goesOn && !isOpen) waiting.push(i);
        isOpen = goesOn;
      }
    }
  }
  return found;
}

/** Marks what looks like the pixel `seed`. Nothing looks like nothing. */
function alike({ data }: Pixels, seed: number, tolerance: number): Uint8Array {
  const found = new Uint8Array(data.length / 4);
  const [red, green, blue] = [data[seed * 4]!, data[seed * 4 + 1]!, data[seed * 4 + 2]!];
  const light = lightOf(red, green, blue);
  const [colourful, bright] = [tolerance * COLOUR, tolerance * LIGHT];
  for (let i = 0, at = 0; i < found.length; i++, at += 4) {
    if (data[at + 3]! < FAINT) continue;
    // What is left of a colour without its light tells the colour alone.
    const away = lightOf(data[at]!, data[at + 1]!, data[at + 2]!) - light;
    if (Math.abs(away) <= bright && Math.abs(data[at]! - red - away) <= colourful && Math.abs(data[at + 2]! - blue - away) <= colourful) found[i] = 1;
  }
  return found;
}

/** Takes in every pixel that lies in it on three sides, or on both where the picture has a corner. */
function close(found: Uint8Array, width: number): void {
  const last = found.length - width;
  const isMissed = (i: number): boolean => {
    if (found[i] !== 0) return false;
    const upright = (i >= width ? found[i - width]! : 0) + (i < last ? found[i + width]! : 0);
    if (!upright) return false;
    const x = i % width;
    const level = (x ? found[i - 1]! : 0) + (x < width - 1 ? found[i + 1]! : 0);
    const isCorner = (i < width || i >= last) && (x === 0 || x === width - 1);
    return upright + level >= (isCorner ? 2 : 3);
  };
  let missed: number[] = [];
  for (let i = 0; i < found.length; i++) if (isMissed(i)) missed.push(i);
  for (let n = 1; missed.length; n++) {
    for (const i of missed) found[i] = 1;
    if (n === DEEP) return;
    missed = missed.flatMap((i) => [i - 1, i + 1, i - width, i + width]).filter(isMissed);
  }
}

/**
 * What holds more than so many times its own size is an outline, a rim or a frame: whoever wants it does not want what lies in it. In anything else, a
 * shirt with its pocket, a car with its stripe, what lies in it belongs to it, and so does its brighter side that the wand did not reach.
 */
const FRAME = 2;
/** In a frame a hole up to this share of it is a speck that the wand missed. */
const SPECK = 1 / 12;

/** What the wand did to a pixel last. MISSED: it is not in the part that was to be kept, but lies inside of it. */
const [CHOSEN, AWAY, MISSED] = [1, 2, 3];
/** From here on a pixel is more in than out. */
const HALF = 128;

/** The part that the wand finds from all its places, one after another, on top of the one that was there before. */
export function look(picture: Pixels, seeds: readonly Seed[], before: Mask | null, { tolerance, isNear }: How): Mask {
  const { width, height } = picture;
  const done = new Uint8Array(width * height);
  for (const { x, y, way } of seeds) {
    const seed = Math.floor(y) * width + Math.floor(x);
    const like = alike(picture, seed, tolerance);
    const found = isNear ? reached(like, width, [seed]) : like;
    close(found, width);
    const inside = way === 'both' ? holes(found, width) : null;
    for (let i = 0; i < done.length; i++) {
      if (inside) { if (!found[i]) done[i] = inside[i] ? MISSED : AWAY; } else if (found[i]) done[i] = way === 'less' ? AWAY : CHOSEN;
    }
  }
  return byWand(laid(done, before, picture), () => laid(whole(done, before, picture), before && bodyOf(before), picture));
}

/** What the wand did, as a part with an edge that is soft for one px. It is made soft once, so that no seam stays between two places. */
function laid(done: Uint8Array, before: Mask | null, picture: Pixels): Mask {
  const part = (isIn: (what: number) => boolean) => {
    const hard = maskOf(picture);
    for (let i = 0; i < done.length; i++) if (isIn(done[i]!)) hard.data[i] = 255;
    return softened(hard);
  };
  const chosen = part((what) => what === CHOSEN);
  return before ? joined(joined(before, part((what) => what >= AWAY), 'less'), chosen, 'more') : chosen;
}

/** The holes in what is marked: from there one does not get to the border of the picture. */
function holes(marked: Uint8Array, width: number): Uint8Array {
  const open = new Uint8Array(marked.length);
  const border: number[] = [];
  for (let i = 0; i < open.length; i++) {
    if (marked[i]) continue;
    open[i] = 1;
    if (i < width || i >= open.length - width || i % width === 0 || i % width === width - 1) border.push(i);
  }
  const outside = reached(open, width, border);
  for (let i = 0; i < open.length; i++) if (outside[i]) open[i] = 0;
  return open;
}

/** What runs along more than half of the border of the picture is the ground: in it lies the thing itself, and nothing that the wand missed. */
function isGround(chosen: Uint8Array, width: number): boolean {
  const height = chosen.length / width;
  let along = 0;
  for (let x = 0; x < width; x++) along += chosen[x]! + chosen[chosen.length - width + x]!;
  for (let y = 0; y < height; y++) along += chosen[y * width]! + chosen[(y + 1) * width - 1]!;
  return along > width + height;
}

/** Numbers the pieces of what is marked, from 1, and says how many of its pixels `counts` lets through. */
function pieces(marked: Uint8Array, width: number, counts: (i: number) => boolean) {
  const numbers = new Int32Array(marked.length);
  const sizes = [0];
  const piece: number[] = [];
  const add = (i: number) => { if (marked[i] && !numbers[i]) { numbers[i] = sizes.length; piece.push(i); } };
  for (let from = 0; from < marked.length; from++) {
    if (!marked[from] || numbers[from]) continue;
    piece.length = 0;
    add(from);
    let size = 0;
    for (let n = 0; n < piece.length; n++) {
      const i = piece[n]!;
      const x = i % width;
      if (counts(i)) size++;
      if (x) add(i - 1);
      if (x < width - 1) add(i + 1);
      if (i >= width) add(i - width);
      if (i < marked.length - width) add(i + width);
    }
    sizes.push(size);
  }
  return { numbers, sizes };
}

/** Which holes in what is chosen are things of their own. What is see-through in a hole is no thing. */
function ownThings(missed: Uint8Array, chosen: Uint8Array, { data, width }: Pixels): (i: number) => boolean {
  const things = pieces(missed, width, (i) => data[i * 4 + 3]! >= FAINT);
  const parts = pieces(chosen, width, () => true);
  // A hole lies in the largest piece around it, there can be crumbs at its edge as well.
  const around = things.sizes.map(() => 0);
  for (let i = 0; i < missed.length; i++) {
    const n = things.numbers[i]!;
    if (!n) continue;
    // A hole never reaches the border.
    for (const by of [-width, -1, 1, width]) if (parts.sizes[parts.numbers[i + by]!]! > parts.sizes[around[n]!]!) around[n] = parts.numbers[i + by]!;
  }
  const held = parts.sizes.map(() => 0);
  for (const [n, size] of things.sizes.entries()) held[around[n]!]! += size;
  const isOwn = things.sizes.map((size, n) => held[around[n]!]! > FRAME * parts.sizes[around[n]!]! && size > SPECK * parts.sizes[around[n]!]!);
  return (i) => isOwn[things.numbers[i]!]!;
}

/** The same with every hole chosen as well, but for things of their own and what somebody took away. */
function whole(done: Uint8Array, before: Mask | null, picture: Pixels): Uint8Array {
  const { width } = picture;
  const isBefore = (mask: Mask) => Uint8Array.from(mask.data, (share) => (share >= HALF ? 1 : 0));
  const was = before && isBefore(before);
  const chosen = done.map((what, i) => (what === CHOSEN || (!what && was?.[i]) ? 1 : 0));
  if (isGround(chosen, width)) return done;
  const missed = holes(chosen, width);
  const old = before && holes(isBefore(bodyOf(before)), width);
  const meant: number[] = [];
  for (let i = 0; i < done.length; i++) if (missed[i] && (done[i] === AWAY || old?.[i])) meant.push(i);
  // What somebody took away stays away, and says nothing about the rest.
  const kept = reached(missed, width, meant);
  const left = missed.map((is, i) => (is && !kept[i] ? 1 : 0));
  const isOwn = ownThings(left, chosen, picture);
  return done.map((what, i) => (left[i] && !isOwn(i) ? CHOSEN : what));
}
