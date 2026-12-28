/** Where the canvas is drawn, worked out without the page. */
import type { Box } from '../../core/box.ts';
import type { Spot } from '../../shared/types.ts';
import type { Camera } from './parts.ts';

export interface Point { x: number; y: number }

const SMALLEST = 0.1;
const LARGEST = 8;
const STEPS = [0.1, 0.15, 0.25, 0.35, 0.5, 0.65, 0.8, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
/** What is shown whole gets no smaller than this: its frames would be dots. */
const LEAST = 0.12;
/** In px of the page: the name above a frame, and the air around what is shown. */
const NAME = 22;
const AIR = 12;
/** A whole board begins at most so far below the top of the free space. */
export const DROP = 34;
/** Height of a notice under the bars. */
export const NEWS = 64;

const between = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));

/** The next step in (1) or out (-1). */
export const nextStep = (scale: number, steps: 1 | -1): number =>
  (steps > 0 ? STEPS.find((step) => step > scale * 1.01) ?? LARGEST : STEPS.findLast((step) => step < scale * 0.99) ?? SMALLEST);

/** Another scale; the point `at` of the page keeps what it shows. */
export function zoomed({ x, y, scale }: Camera, wish: number, at: Point): Camera {
  const next = between(wish, SMALLEST, LARGEST);
  const by = next / scale;
  return { scale: next, x: at.x - (at.x - x) * by, y: at.y - (at.y - y) * by };
}

/**
 * A box of the canvas whole in the free space of the page, with the names above it, as large as that allows but at most `most` times its
 * size. `drop`: so far down from the top it may begin at most, otherwise it stands in the middle.
 */
export function fitted(box: Box, free: Box, most = 1, drop = Infinity): Camera {
  const [w, h] = [Math.max(1, free.w - 2 * AIR), Math.max(1, free.h - 2 * AIR - NAME)];
  const scale = Math.min(LARGEST, most, Math.max(LEAST, Math.min(w / box.w, h / box.h)));
  // What does not fit even so is shown from its left top corner on.
  const [right, down] = [Math.max(0, (w - box.w * scale) / 2), between((h - box.h * scale) / 2, 0, drop)];
  return { scale, x: free.x + AIR + right - box.x * scale, y: free.y + AIR + NAME + down - box.y * scale };
}

/** Whether there is room for all of a box and its names at this size. */
export const hasRoom = (box: Box, scale: number, free: Box): boolean => box.w * scale <= free.w - 2 * AIR && box.h * scale <= free.h - 2 * AIR - NAME;

/**
 * Moves as little as it takes to show a box with its name in the free space, or as much of it as there is room for. `above`: so much is left
 * free over it as well, when there is room.
 */
export function revealed({ x, y, scale }: Camera, box: Box, free: Box, above = 0): Camera {
  const shift = (start: number, size: number, from: number, room: number) => {
    const [first, last] = [from - start, from + room - start - size];
    return between(0, Math.min(first, last), Math.max(first, last));
  };
  const over = Math.max(0, Math.min(above, free.h - 2 * AIR - NAME - box.h * scale));
  return {
    scale,
    x: x + shift(x + box.x * scale, box.w * scale, free.x + AIR, free.w - 2 * AIR),
    y: y + shift(y + box.y * scale - NAME - over, box.h * scale + NAME + over, free.y + AIR, free.h - 2 * AIR),
  };
}

/** On the way from one camera to another, `part` from 0 to 1. The one point of the page where both show the same shows it all the way. */
export function underway(from: Camera, to: Camera, part: number): Camera {
  const scale = from.scale * (to.scale / from.scale) ** part;
  const grown = to.scale - from.scale;
  const by = Math.abs(grown) < 1e-6 ? part : (scale - from.scale) / grown;
  return { scale, x: from.x + (to.x - from.x) * by, y: from.y + (to.y - from.y) * by };
}

/** Shows a point of the canvas in the middle of the free space. */
export function centred([x, y]: Spot, wish: number, free: Box): Camera {
  const scale = between(wish, SMALLEST, LARGEST);
  return { scale, x: free.x + free.w / 2 - x * scale, y: free.y + free.h / 2 - y * scale };
}

/** The part of the canvas that a box of the page shows. */
export const shownIn = ({ x, y, scale }: Camera, page: Box): Box => ({ x: (page.x - x) / scale, y: (page.y - y) / scale, w: page.w / scale, h: page.h / scale });
