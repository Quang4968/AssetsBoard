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
  return byWand(laid(done, before, picture), () => laid(whole(done, before, width), before && bodyOf(before), picture));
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

/** The same with every hole chosen as well, but for those that somebody made. */
function whole(done: Uint8Array, before: Mask | null, width: number): Uint8Array {
  const isBefore = (mask: Mask) => Uint8Array.from(mask.data, (share) => (share >= HALF ? 1 : 0));
  const was = before && isBefore(before);
  const missed = holes(done.map((what, i) => (what === CHOSEN || (!what && was?.[i]) ? 1 : 0)), width);
  const old = before && holes(isBefore(bodyOf(before)), width);
  const meant: number[] = [];
  for (let i = 0; i < done.length; i++) if (missed[i] && (done[i] === AWAY || old?.[i])) meant.push(i);
  const kept = reached(missed, width, meant);
  return done.map((what, i) => (missed[i] && !kept[i] ? CHOSEN : what));
}
