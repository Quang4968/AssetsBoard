/** Where two versions of one picture lie on each other. One is a part that was cut out of the other, or it was touched up and trimmed anew. */
import type { Pixels, Variant } from '../../shared/types.ts';

interface Place { x: number; y: number }

export type Sized = Pick<Variant, 'width' | 'height' | 'id' | 'parent' | 'requestId'>;
/** Two sizes that differ by less are most likely those of one picture that was touched up. */
const ALIKE = 0.8;
/**
 * Whether a px of one version is as large as a px of the other. What a person made out of a picture by hand keeps its scale, while the image tool draws
 * in any size. `isPart`: only a part of the newer one was drawn anew, and the rest is its source as it was.
 */
export function shareScale(older: Sized, newer: Sized, isPart: boolean): boolean {
  if (newer.parent === older.id && (isPart || newer.requestId === null)) return true;
  return [older.width / newer.width, older.height / newer.height].every((by) => by > ALIKE && by < 1 / ALIKE);
}

/** So many points of the picture are looked at across and down. */
const POINTS = 40;
/** So many places are tried in each direction at most, before every one around the best of them. */
const PLACES = 60;
/** The most that colours can say. Where they were changed they are others wherever the pictures lie, but the outline is the same. */
const MOST = 60;

/** How much a point of one picture differs from a point of the other. The more see-through it is, the less its colour says. */
function difference(a: Pixels, i: number, b: Pixels, k: number): number {
  const [one, other] = [a.data[i + 3]!, b.data[k + 3]!];
  let colour = 0;
  for (let c = 0; c < 3; c++) colour += Math.abs(a.data[i + c]! - b.data[k + c]!);
  return Math.abs(one - other) + Math.min(MOST, (colour * Math.min(one, other)) / 255);
}

/** The point of `a` at which the corner of `b` lies, so that both show the same at most places. In each direction the smaller one stays inside the larger one. */
export function matchOf(a: Pixels, b: Pixels): Place {
  const [across, down] = [a.width - b.width, a.height - b.height];
  /** Points of the part that both have, wherever they lie. One here and one there: so a wrong place is found out after a few of them. */
  const points = Array.from({ length: POINTS ** 2 }, (_, n) => {
    const at = (n * 617) % POINTS ** 2;
    const on = (nth: number, side: number) => Math.floor(((nth + 0.5) * side) / POINTS);
    return [on(at % POINTS, Math.min(a.width, b.width)), on(Math.floor(at / POINTS), Math.min(a.height, b.height))] as const;
  });
  let best = { x: 0, y: 0, sum: Infinity };
  const look = (x: number, y: number) => {
    let sum = 0;
    for (const [left, top] of points) {
      const i = (top + Math.max(0, y)) * a.width + left + Math.max(0, x);
      const k = (top + Math.max(0, -y)) * b.width + left + Math.max(0, -x);
      sum += difference(a, i * 4, b, k * 4);
      if (sum >= best.sum) return;
    }
    best = { x, y, sum };
  };
  const [left, right, top, bottom] = [Math.min(0, across), Math.max(0, across), Math.min(0, down), Math.max(0, down)];
  /** Tries the places from one to another, so many px apart. */
  const search = (x0: number, y0: number, x1: number, y1: number, step: number) => {
    for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) look(x, y);
  };
  // Most often only one side was cut off.
  for (const x of [0, across]) for (const y of [0, down]) look(x, y);
  const step = Math.max(1, Math.ceil(Math.max(right - left, bottom - top) / PLACES));
  const half = step >> 1;
  // A part that was cut out is there exactly. As long as it is not found it is looked for between the places that were tried.
  for (const [u, v] of [[0, 0], [half, half], [half, 0], [0, half]] as const) {
    if (!best.sum) break;
    search(left + u, top + v, right, bottom, step);
    if (step === 1) break;
    const { x, y } = best;
    search(Math.max(left, x - step), Math.max(top, y - step), Math.min(right, x + step), Math.min(bottom, y + step), 1);
  }
  return { x: best.x, y: best.y };
}
