/** One stroke of a brush: the way it goes, and the picture that comes of it. Nothing is copied whole while the hand moves. */
import type { Frame, Pixels } from '../../shared/types.ts';
import { join } from '../image/pixels.ts';
import { gapOf, isSoft, lay, type Spot } from './dab.ts';
import type { Ink } from './ink.ts';
import type { Mask, Point } from './look.ts';

/** `size` in px of the picture, the others in percent. `strength`: so much of a pixel is covered at most, also where the stroke crosses itself. */
export interface Brush { size: number; hard: number; strength: number }

/** same: every pixel stayed as it was. outside: because all of them are outside of the chosen part. empty: because there is nothing to see. */
export type Outcome = 'changed' | 'same' | 'outside' | 'empty';

export interface Stroke {
  /** The picture with the stroke in it, one and the same all the time. */
  readonly picture: Pixels;
  /** The brush goes on to this point. The first time it touches down there. `part`: so much of its size, for a pen. */
  to(at: Point, part?: number): void;
  /** Brings the picture in line with where the brush has been, and says where something can be new. Null: nowhere. */
  paint(): Frame | null;
  /** Everything that was painted. */
  frame(): Frame | null;
  /** What came of it. */
  outcome(): Outcome;
}

/** Up to this size a brush goes from the middle of one pixel to the middle of another. Between them it would touch four and cover none. */
const FINE = 2;

export function startStroke(before: Pixels, { size, hard: percent, strength }: Brush, ink: Ink, mask: Mask | null): Stroke {
  const { width, height, data: was } = before;
  const picture: Pixels = { data: was.slice(), width, height };
  const cover = { data: new Float32Array(width * height), width, height };
  const hard = percent / 100;
  const adds = isSoft(size / 2, hard);
  let last: Spot | null = null;
  /** So many px ago a soft brush was put down the last time. */
  let since = 0;
  let fresh: Frame | null = null;
  let all: Frame | null = null;

  const touch = (from: Spot, to: Spot) => {
    const part = lay(cover, from, to, hard, adds);
    if (part.right > part.left && part.bottom > part.top) fresh = fresh ? join(fresh, part) : part;
  };
  /** A soft brush is put down again and again on its way. */
  const dabs = (from: Spot, to: Spot) => {
    const far = Math.hypot(to.x - from.x, to.y - from.y);
    let at = Math.max(0, gapOf(from.radius, hard) - since);
    since += far;
    while (at <= far) {
      const t = far && at / far;
      const spot = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, radius: from.radius + (to.radius - from.radius) * t };
      touch(spot, spot);
      since = far - at;
      at += gapOf(spot.radius, hard);
    }
  };

  return {
    picture,
    to({ x, y }, part = 1) {
      const radius = (size / 2) * part;
      const next = size > FINE ? { x, y, radius } : { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5, radius };
      if (!last) touch(next, next); else if (adds) dabs(last, next); else touch(last, next);
      last = next;
    },
    paint() {
      const part = fresh;
      if (!part) return null;
      const [now, covered, inside, most] = [picture.data, cover.data, mask?.data, strength / 100];
      for (let y = part.top; y < part.bottom; y++) {
        for (let x = part.left, n = y * width + x; x < part.right; x++, n++) {
          if (!covered[n]) continue;
          const share = covered[n]! * most * (inside ? inside[n]! / 255 : 1);
          if (share) ink(was, now, n * 4, share, x, y);
        }
      }
      all = all ? join(all, part) : part;
      fresh = null;
      return part;
    },
    frame: () => all,
    outcome() {
      if (!all) return 'same';
      // Four bytes at once.
      const [a, b] = [was, picture.data].map(({ buffer, byteOffset }) => new Uint32Array(buffer, byteOffset, width * height)) as [Uint32Array, Uint32Array];
      let came: Outcome = 'outside';
      for (let y = all.top; y < all.bottom; y++) {
        for (let n = y * width + all.left; n < y * width + all.right; n++) {
          if (a[n] !== b[n]) return 'changed';
          if (!cover.data[n] || (mask && !mask.data[n])) continue;
          if (was[n * 4 + 3]) came = 'same'; else if (came === 'outside') came = 'empty';
        }
      }
      return came;
    },
  };
}

/**
 * Shift keeps a stroke level or upright, from where the brush is when it is pressed. Which of both, the hand says with its first `slack` px: until
 * then there is no point to go to.
 */
export function createRuler(slack: number): (at: Point, isOn: boolean) => Point | null {
  let last: Point | null = null;
  let from: Point | null = null;
  let way: 'level' | 'upright' | null = null;
  return (at, isOn) => {
    if (!isOn || !last) { from = way = null; return (last = at); }
    from ??= last;
    const [far, high] = [Math.abs(at.x - from.x), Math.abs(at.y - from.y)];
    if (!way && Math.max(far, high) < slack) return null;
    way ??= far >= high ? 'level' : 'upright';
    return (last = way === 'level' ? { x: at.x, y: from.y } : { x: from.x, y: at.y });
  };
}
