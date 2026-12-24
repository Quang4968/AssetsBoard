/** Boxes on the canvas: x and y of the left top corner, w and h. */
export interface Size { w: number; h: number }
export interface Box extends Size { x: number; y: number }

/** Whether two boxes have any part in common. */
export const meets = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** Whether `b` lies in `a` whole. */
export const holds = (a: Box, b: Box): boolean => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
/** Larger by so much on every side. */
export const grown = ({ x, y, w, h }: Box, by: number): Box => ({ x: x - by, y: y - by, w: w + 2 * by, h: h + 2 * by });
/** How much of the smaller one of two boxes the other one covers, from 0 to 1. */
export function covered(a: Box, b: Box): number {
  const across = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const down = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return across > 0 && down > 0 ? (across * down) / Math.min(a.w * a.h, b.w * b.h) : 0;
}

/** The smallest box around all of them, null around none. */
export function around(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, w, h } of boxes) { left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x + w); bottom = Math.max(bottom, y + h); }
  return { x: left, y: top, w: right - left, h: bottom - top };
}
