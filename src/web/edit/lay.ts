/** Lays a thing with soft edges on a picture, with plain arithmetic: what it does not touch stays exactly as it is. */
import type { Pixels } from '../../shared/types.ts';
import type { Mask } from './look.ts';
import type { Part } from './warp.ts';

/** Where something was cut out of the picture before: each pixel is missing there by as much as the mask says. */
export interface Hole { mask: Mask; left: number; top: number }

const missingAt = ({ mask: { data, width, height }, left, top }: Hole, x: number, y: number): number =>
  (x < left || y < top || x >= left + width || y >= top + height ? 0 : data[(y - top) * width + x - left]!);
const asPixels = ({ data, width, height }: Pixels) => new Uint32Array(data.buffer, data.byteOffset, width * height);

/**
 * Writes the part into the picture, with its corner on this pixel. It covers what is below it. But where its soft edge meets the soft edge of the
 * hole, both fill the pixel together, as two halves of a cut that is closed again: no line stays where a part was only turned in its place.
 */
export function lay(on: Pixels, { picture, mask }: Part, left: number, top: number, hole: Hole | null = null): void {
  const { data, width, height } = picture;
  const [whole, onWhole] = [asPixels(picture), asPixels(on)];
  for (let y = Math.max(0, -top); y < Math.min(height, on.height - top); y++) {
    for (let x = Math.max(0, -left); x < Math.min(width, on.width - left); x++) {
      const from = y * width + x;
      const alpha = data[from * 4 + 3]!;
      if (!alpha) continue;
      const to = (top + y) * on.width + left + x;
      const below = on.data[to * 4 + 3]!;
      if (alpha === 255 || !below) { onWhole[to] = whole[from]!; continue; }
      const missing = hole ? missingAt(hole, left + x, top + y) : 0;
      const cover = mask ? Math.max(alpha, mask.data[from]!) : alpha;
      // So much of what is there still lies below it.
      const hidden = cover > missing ? ((alpha / cover) * (cover - missing)) / (255 - missing) : 0;
      const rest = below * (1 - hidden);
      for (let c = 0; c < 3; c++) on.data[to * 4 + c] = (data[from * 4 + c]! * alpha + on.data[to * 4 + c]! * rest) / (alpha + rest);
      on.data[to * 4 + 3] = alpha + rest;
    }
  }
}
