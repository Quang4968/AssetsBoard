/** Glass: an image tool draws it so that the ground shines through. In the game it is solid, only its colours say that it is glass. */
import type { Pixels } from '../../shared/types.ts';
import { HAZE } from '../image/pixels.ts';
import type { Rgb } from './colour.ts';
import type { Mask } from './look.ts';

/** Between these a pixel is there and lets something shine through. */
const [FAINT, SOLID] = [40, 236];
/** From this share of what can be seen on, a picture has glass in it. */
const GLASS = 0.08;
/** What is seen behind glass: a light sky. */
const BEHIND: Rgb = [226, 236, 242];
/** The soft edge of an item is so many pixels wide. There a pixel is see-through as well, but only because the item ends. */
const EDGE = 2;

/** Whether the item ends within a few pixels of this one. */
function isAtEdge({ data, width, height }: Pixels, x: number, y: number): boolean {
  const isEmpty = (u: number, v: number) => u < 0 || v < 0 || u >= width || v >= height || data[(v * width + u) * 4 + 3]! <= FAINT;
  for (let by = 1; by <= EDGE; by++) if (isEmpty(x - by, y) || isEmpty(x + by, y) || isEmpty(x, y - by) || isEmpty(x, y + by)) return true;
  return false;
}

/** There is glass in the picture, or in the part of it that `mask` tells. */
export function hasGlass(picture: Pixels, mask: Mask | null): boolean {
  const { data, width, height } = picture;
  let seen = 0;
  let through = 0;
  for (let y = 0, p = 0; y < height; y++) for (let x = 0; x < width; x++, p++) {
    const alpha = data[p * 4 + 3]!;
    if (alpha <= HAZE || (mask && mask.data[p]! < 128)) continue;
    seen++;
    if (alpha > FAINT && alpha < SOLID && !isAtEdge(picture, x, y)) through++;
  }
  return through > seen * GLASS;
}

/** The most solid pixel around this one: how solid the item is where its edge begins. */
function strongest({ data, width, height }: Pixels, x: number, y: number): number {
  let most = 0;
  for (let v = Math.max(0, y - EDGE); v <= Math.min(height - 1, y + EDGE); v++) {
    for (let u = Math.max(0, x - EDGE); u <= Math.min(width - 1, x + EDGE); u++) most = Math.max(most, data[(v * width + u) * 4 + 3]!);
  }
  return most;
}

/** The picture with something pale behind its glass, so that nothing shines through any more. Edges stay soft. With a mask only there. */
export function solid(picture: Pixels, mask: Mask | null): Pixels {
  const { data, width, height } = picture;
  const made = data.slice();
  for (let y = 0, p = 0; y < height; y++) for (let x = 0; x < width; x++, p++) {
    const i = p * 4;
    const alpha = data[i + 3]!;
    const much = mask ? mask.data[p]! / 255 : 1;
    if (!alpha || alpha === 255 || !much) continue;
    const own = isAtEdge(picture, x, y) ? strongest(picture, x, y) : alpha;
    const glass = own / 255;
    // What is hardly there is no glass, it fades out: a shadow, a glow.
    const full = Math.min(1, Math.max(0, (glass - 0.12) / 0.3)) * (alpha / own) * 255;
    const next = alpha + (full - alpha) * much;
    // Colours count as much as they are seen.
    const [before, after] = next ? [(alpha * (1 - much)) / next, (full * much) / next] : [1, 0];
    for (let c = 0; c < 3; c++) made[i + c] = data[i + c]! * before + (data[i + c]! * glass + BEHIND[c]! * (1 - glass)) * after;
    made[i + 3] = next;
  }
  return { data: made, width, height };
}
