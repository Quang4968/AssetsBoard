/** A picture that is bent, turned or stretched against another one: where each pixel of that one is found on it, and how it is brought there. */
import type { View } from './copies.ts';
import type { Pixels } from './pixels.ts';
import { blank } from './pixels.ts';
import { cubic } from './resize.ts';

/** For every pixel where it is found instead: so many px to the right of it, and below. */
export interface Bend { right: Float32Array; low: Float32Array }

/** The same on other pixels: place n of them is place n * step + start of those it was found on. */
export function finer({ right, low }: Bend, { width, height }: View, wide: number, high: number, step: number, start: number): Bend {
  const made: Bend = { right: new Float32Array(wide * high), low: new Float32Array(wide * high) };
  for (let y = 0, i = 0; y < high; y++) {
    const v = Math.min(Math.max((y + 0.5) * step + start - 0.5, 0), height - 1.001);
    for (let x = 0; x < wide; x++, i++) {
      const u = Math.min(Math.max((x + 0.5) * step + start - 0.5, 0), width - 1.001);
      made.right[i] = between(right, width, u, v) / step;
      made.low[i] = between(low, width, u, v) / step;
    }
  }
  return made;
}
/** The value between four pixels. */
function between(values: Float32Array, width: number, x: number, y: number): number {
  const [left, top] = [x | 0, y | 0];
  const [right, low] = [x - left, y - top];
  const n = top * width + left;
  return (values[n]! * (1 - right) + values[n + 1]! * right) * (1 - low) + (values[n + width]! * (1 - right) + values[n + width + 1]! * right) * low;
}

export function moved(view: View, { right, low }: Bend): View {
  const { width, height } = view;
  const made = { width, height, alpha: new Float32Array(right.length), light: new Float32Array(right.length) };
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const [u, v] = [Math.min(Math.max(x + right[i]!, 0), width - 1.001), Math.min(Math.max(y + low[i]!, 0), height - 1.001)];
      made.alpha[i] = between(view.alpha, width, u, v);
      made.light[i] = between(view.light, width, u, v);
    }
  }
  return made;
}

/** Every pixel from where it is found. Colours are multiplied with alpha meanwhile. */
export function bent({ data, width, height }: Pixels, { right, low }: Bend): Pixels {
  const made = blank(width, height);
  const sum = [0, 0, 0, 0];
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const [u, v] = [x + right[i]!, y + low[i]!];
      const [left, top] = [Math.floor(u), Math.floor(v)];
      sum.fill(0);
      for (let row = top - 1; row <= top + 2; row++) {
        if (row < 0 || row >= height) continue;
        const high = cubic(v - row);
        for (let column = left - 1; column <= left + 2; column++) {
          if (column < 0 || column >= width) continue;
          const at = (row * width + column) * 4;
          const share = high * cubic(u - column) * data[at + 3]!;
          sum[0]! += data[at]! * share; sum[1]! += data[at + 1]! * share; sum[2]! += data[at + 2]! * share; sum[3]! += share;
        }
      }
      const alpha = sum[3]!;
      if (alpha < 0.5) continue;
      for (let c = 0; c < 3; c++) made.data[i * 4 + c] = sum[c]! / alpha;
      made.data[i * 4 + 3] = alpha;
    }
  }
  return made;
}
