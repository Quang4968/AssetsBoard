/** Parts of a picture, one byte per pixel. Every function here makes a new mask and leaves the one it gets as it is. */
import type { Frame } from '../../shared/types.ts';
import type { Mask, Point, Way } from './look.ts';

type Size = Pick<Mask, 'width' | 'height'>;

/** A part to which no pixel belongs by as much as this, a tenth, cannot be seen anywhere. */
const SEEN = 26;
/** What a pixel gets from a neighbour at its corner when the part grows by one: so much of it is less than one px away. */
const CORNER = Math.PI / 4;

export const maskOf = ({ width, height }: Size, share = 0): Mask => ({ data: new Uint8ClampedArray(width * height).fill(share), width, height });

export function isEmpty({ data }: Mask): boolean {
  for (let i = 0; i < data.length; i++) if (data[i]! >= SEEN) return false;
  return true;
}

/** The box around every pixel that belongs to it, by however little. Null when there is none. */
export function boxOf({ data, width, height }: Mask): Frame | null {
  const box = { left: width, top: height, right: 0, bottom: 0 };
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (!data[i]) continue;
      if (x < box.left) box.left = x;
      if (x >= box.right) box.right = x + 1;
      if (y < box.top) box.top = y;
      box.bottom = y + 1;
    }
  }
  return box.right ? box : null;
}

/** What lies within a closed line, also when it crosses itself or leaves the picture. A pixel on the line belongs to it by as much as lies inside. */
export function within(line: readonly Point[], { width, height }: Size): Mask {
  // By how much each pixel lies more within than the one before it. Added up along a row, that is how much of it lies within.
  const steps = new Float32Array(width * height);
  line.forEach((point, n) => {
    const next = line[(n + 1) % line.length]!;
    if (point.y === next.y) return;
    const [top, low, way] = point.y < next.y ? [point, next, 1] : [next, point, -1];
    const slope = (low.x - top.x) / (low.y - top.y);
    for (let y = Math.max(0, Math.floor(top.y)); y < Math.min(height, low.y); y++) {
      const [from, to] = [Math.max(y, top.y), Math.min(y + 1, low.y)];
      const [a, b] = [top.x + (from - top.y) * slope, top.x + (to - top.y) * slope];
      const [left, right] = [Math.min(a, b), Math.max(a, b)];
      /** How much of this row lies to the right of the line, counted up to x. */
      const upTo = (x: number) => (x <= left ? 0 : x >= right ? x - (left + right) / 2 : (x - left) ** 2 / (2 * (right - left)));
      let before = 0;
      let x = Math.max(0, Math.floor(left));
      for (; x < Math.min(width, right); x++) {
        const share = upTo(x + 1) - upTo(x);
        steps[y * width + x]! += (share - before) * (to - from) * way;
        before = share;
      }
      if (x < width) steps[y * width + x]! += (1 - before) * (to - from) * way;
    }
  });
  const made = maskOf({ width, height });
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0, sum = 0; x < width; x++, i++) made.data[i] = Math.abs(sum += steps[i]!) * 255;
  }
  return made;
}

/** One part together with another one, see Way. */
export function joined(old: Mask, next: Mask, way: Way): Mask {
  if (way === 'new') return next;
  const made = maskOf(old);
  for (let i = 0; i < made.data.length; i++) {
    const [a, b] = [old.data[i]!, next.data[i]!];
    made.data[i] = way === 'more' ? a + b - (a * b) / 255 : (a * (way === 'less' ? 255 - b : b)) / 255;
  }
  return made;
}

/** All that did not belong to it. */
export function inverse(mask: Mask): Mask {
  const made = maskOf(mask);
  for (let i = 0; i < made.data.length; i++) made.data[i] = 255 - mask.data[i]!;
  return made;
}

/** Larger by one px all around. Beyond the border the picture goes on as it is there, for all of these: what touches the border keeps touching it. */
export function grown(mask: Mask): Mask {
  const { data, width, height } = mask;
  const made = maskOf(mask);
  for (let y = 0, i = 0; y < height; y++) {
    const up = y ? -width : 0;
    const down = y < height - 1 ? width : 0;
    for (let x = 0; x < width; x++, i++) {
      const left = x ? -1 : 0;
      const right = x < width - 1 ? 1 : 0;
      const sides = Math.max(data[i]!, data[i + left]!, data[i + right]!, data[i + up]!, data[i + down]!);
      if (sides === 255) { made.data[i] = 255; continue; }
      made.data[i] = Math.max(sides, CORNER * Math.max(data[i + up + left]!, data[i + up + right]!, data[i + down + left]!, data[i + down + right]!));
    }
  }
  return made;
}

/** Smaller by one px all around. */
export const shrunk = (mask: Mask): Mask => inverse(grown(inverse(mask)));

/** Its edge fades over one px more on both sides, each time. */
export function softened(mask: Mask, times = 1): Mask {
  const { width, height } = mask;
  let { data } = mask;
  for (let n = 0; n < times; n++) {
    // Along the rows first, then down the columns: each pixel counts twice, its two neighbours once.
    const across = new Uint16Array(data.length);
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) across[i] = data[x ? i - 1 : i]! + 2 * data[i]! + data[x < width - 1 ? i + 1 : i]!;
    }
    data = new Uint8ClampedArray(data.length);
    for (let y = 0, i = 0; y < height; y++) {
      const up = y ? -width : 0;
      const down = y < height - 1 ? width : 0;
      for (let x = 0; x < width; x++, i++) data[i] = (across[i + up]! + 2 * across[i]! + across[i + down]!) / 16;
    }
  }
  return { data, width, height };
}

/**
 * The wand leaves two things open. What it missed inside of a part, like the stitches on a cloth, still belongs to it when it is cleared, moved
 * or taken out, but what somebody took away does not. So a part has a second mask for that, its body, made when it is asked for. And the wand
 * stops short of the pixels at the edge that are a mix of the part and of what lies beside it.
 */
interface Found { body: () => Mask; isShort: boolean }
const found = new WeakMap<Mask, Found>();
export const bodyOf = (mask: Mask): Mask => found.get(mask)?.body() ?? mask;
export const isShort = (mask: Mask): boolean => found.get(mask)?.isShort ?? false;
export function byWand(mask: Mask, makeBody: () => Mask, stopsShort = true): Mask {
  let body: Mask | undefined;
  found.set(mask, { body: () => (body ??= makeBody()), isShort: stopsShort });
  return mask;
}
/** `mask`, and so many px more where the wand stopped short of the edge of `part`. */
export function withRim(part: Mask, mask: Mask, deep: number): Mask {
  for (let n = 0; n < deep && isShort(part); n++) mask = grown(mask);
  return mask;
}
/** Does the same to a part and to its body. `keepsEdge`: most of the edge is still where the wand left it. */
export function changed(mask: Mask, change: (mask: Mask) => Mask, keepsEdge = false): Mask {
  const next = change(mask);
  return found.has(mask) ? byWand(next, () => change(bodyOf(mask)), keepsEdge && isShort(mask)) : next;
}
