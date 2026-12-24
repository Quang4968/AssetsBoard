/** How much of each pixel a round brush covers on its way. Only arithmetic, see stroke.ts. */
import type { Frame } from '../../shared/types.ts';
import type { Point } from './look.ts';

/** What a stroke covers so far, 0 to 1 for each pixel. */
export interface Cover { data: Float32Array; width: number; height: number }
/** The brush at one place. */
export interface Spot extends Point { radius: number }

/** The soft edge of a brush, in px. `hard`: 0 to 1. */
const softOf = (radius: number, hard: number): number => radius * (1 - hard);
/** Its edge is wide enough to be seen as a soft one. */
export const isSoft = (radius: number, hard: number): boolean => softOf(radius, hard) > 1;

/** How wide the edge is and where it ends. That of a hard brush is one px wide with the brush's own size in its middle: so it looks smooth. */
function edgeOf(radius: number, hard: number): [wide: number, end: number] {
  const soft = softOf(radius, hard);
  const end = radius + Math.max(0, 1 - soft) / 2;
  return [Math.min(end, Math.max(1, soft)), end];
}

/** How far a soft brush may go before it is put down again. Farther apart, its round edges would show as beads: the thinner its edge, the sooner. */
export const gapOf = (radius: number, hard: number): number =>
  Math.max(0.25, 0.4 * Math.sqrt(radius * Math.min(0.16 * radius, edgeOf(radius, hard)[0])));

/**
 * Lays the brush along the straight way between two places, or puts it down once where both are the same, and says where it reached.
 * `adds`: what lies over each other adds up, never beyond 1. Otherwise the most counts: then a line has the same edge all along.
 */
export function lay({ data, width, height }: Cover, from: Spot, to: Spot, hard: number, adds: boolean): Frame {
  const [wide, end] = edgeOf(from.radius, hard);
  const [wideTo, endTo] = edgeOf(to.radius, hard);
  const left = Math.max(0, Math.floor(Math.min(from.x - end, to.x - endTo)));
  const right = Math.min(width, Math.ceil(Math.max(from.x + end, to.x + endTo)));
  const top = Math.max(0, Math.floor(Math.min(from.y - end, to.y - endTo)));
  const bottom = Math.min(height, Math.ceil(Math.max(from.y + end, to.y + endTo)));
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const long = dx * dx + dy * dy;
  for (let y = top; y < bottom; y++) {
    const down = y + 0.5 - from.y;
    for (let x = left, i = y * width + left; x < right; x++, i++) {
      const was = data[i]!;
      if (was === 1) continue;
      const along = x + 0.5 - from.x;
      // The place on the way that is nearest to this pixel: 0 is where it begins, 1 where it ends.
      const at = long ? Math.min(1, Math.max(0, (along * dx + down * dy) / long)) : 0;
      const u = along - at * dx;
      const v = down - at * dy;
      const share = (end + at * (endTo - end) - Math.sqrt(u * u + v * v)) / (wide + at * (wideTo - wide));
      if (share <= 0) continue;
      if (share >= 1) data[i] = 1;
      else if (adds) data[i] = was + share * share * (3 - 2 * share) * (1 - was);
      else if (share > was) data[i] = share;
    }
  }
  return { left, top, right: Math.max(left, right), bottom: Math.max(top, bottom) };
}
