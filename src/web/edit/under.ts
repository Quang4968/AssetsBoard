/** What lies under the pointer: a colour to take, and how light the picture is there. */
import type { Pixels } from '../../shared/types.ts';
import { lightOf, type Rgb } from './colour.ts';
import type { Mask, Point } from './look.ts';

/** Alpha up to here is haze or a soft edge: what a person sees there is not its colour. */
const FAINT = 40;

/** The colour at a point: the average of the 3 x 3 pixels around it, as far as they can be seen. Null where there is nothing. */
export function colourAt({ data, width, height }: Pixels, at: Point): Rgb | null {
  const [x, y] = [Math.floor(at.x), Math.floor(at.y)];
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  let [red, green, blue, count] = [0, 0, 0, 0];
  for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++) {
    for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) {
      const i = (v * width + u) * 4;
      if (data[i + 3]! <= FAINT) continue;
      red += data[i]!; green += data[i + 1]!; blue += data[i + 2]!;
      count++;
    }
  }
  return count ? [red / count, green / count, blue / count] : null;
}

/** How light the picture usually is around a point, 0 to 255, inside of the mask. Where nothing is within the radius: of what is nearest. */
export function usualLight({ data, width, height }: Pixels, mask: Mask | null, { x, y }: Point, radius: number): number {
  const farthest = Math.abs(x) + Math.abs(y) + width + height;
  for (let reach = Math.max(4, radius); ; reach *= 2) {
    let [sum, all] = [0, 0];
    for (let v = Math.max(0, Math.floor(y - reach)); v < Math.min(height, y + reach); v++) {
      for (let u = Math.max(0, Math.floor(x - reach)); u < Math.min(width, x + reach); u++) {
        const n = v * width + u;
        const weight = data[n * 4 + 3]! * (mask ? mask.data[n]! : 1);
        if (!weight || Math.hypot(u + 0.5 - x, v + 0.5 - y) > reach) continue;
        sum += lightOf(data[n * 4]!, data[n * 4 + 1]!, data[n * 4 + 2]!) * weight;
        all += weight;
      }
    }
    if (all) return sum / all;
    if (reach > farthest) return 128;
  }
}
