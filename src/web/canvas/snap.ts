/** Brings a frame that is carried in line with others near it. Numbers only, all in px of the canvas. */
import type { Box } from '../../core/box.ts';
import type { Spot } from '../../shared/types.ts';

export interface Snapped {
  /** Where the frame comes to rest, in whole px. */
  spot: Spot;
  /** The lines that show with what it is in line: each as long as the two frames it joins, and without any width. */
  guides: Box[];
}

/** Sideways and up and down: where a box begins and how long it is that way, then the same across. */
const SIDEWAYS = ['x', 'w', 'y', 'h'] as const;
const UPRIGHT = ['y', 'h', 'x', 'w'] as const;
type Way = typeof SIDEWAYS | typeof UPRIGHT;
/** The lines of a frame that can be in line with the same one of another: its begin, its middle and its end. */
const LINES = [0, 0.5, 1];
/** Distances that differ by less are the same. */
const SAME = 1e-6;

/** `box`: the frame where the hand has it. Its left, middle or right goes to that of another frame at most `reach` away, its top, middle or bottom likewise. */
export function snap(box: Box, others: Box[], reach: number): Snapped {
  const across = nearest(box, others, reach, SIDEWAYS);
  const down = nearest(box, others, reach, UPRIGHT);
  const rest = { ...box, x: Math.round(box.x + (across?.by ?? 0)), y: Math.round(box.y + (down?.by ?? 0)) };
  const guides: Box[] = [];
  if (across) guides.push({ x: across.line, w: 0, ...both(rest, across.other, 'y', 'h') });
  if (down) guides.push({ y: down.line, h: 0, ...both(rest, down.other, 'x', 'w') });
  return { spot: [rest.x, rest.y], guides };
}

/** From where the first of two boxes begins to where the last one ends. */
function both<At extends 'x' | 'y', Long extends 'w' | 'h'>(a: Box, b: Box, at: At, long: Long): Pick<Box, At | Long> {
  const from = Math.min(a[at], b[at]);
  return { [at]: from, [long]: Math.max(a[at] + a[long], b[at] + b[long]) - from } as Pick<Box, At | Long>;
}

/** The line that is nearest. Of several as near that of the closest frame, so that the guide stays short. */
function nearest(box: Box, others: Box[], reach: number, [at, long, side, wide]: Way) {
  let best: { by: number; line: number; gap: number; other: Box } | null = null;
  for (const other of others) {
    const gap = Math.max(0, other[side] - box[side] - box[wide], box[side] - other[side] - other[wide]);
    for (const share of LINES) {
      const line = other[at] + other[long] * share;
      const by = line - box[at] - box[long] * share;
      const further = Math.abs(by) - (best ? Math.abs(best.by) : reach);
      if (further > SAME || (best && further > -SAME && gap >= best.gap)) continue;
      best = { by, line, gap, other };
    }
  }
  return best;
}
