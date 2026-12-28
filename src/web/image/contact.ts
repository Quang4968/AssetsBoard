/** A sheet with many small pictures, each with its number, for an AI that looks at a library. Only arithmetic: the worker draws. */
import type { Spot, Words } from './overview.ts';
import { fit } from './resize.ts';

export const COLUMNS = 6;
/** px. A cell with the line for its number above. Shrunk to 768 px the numbers are still 20 px high. */
const [CELL, LINE, NUMBER] = [180, 38, 30];
/** Around the picture in its cell. */
const AIR = 8;

export interface Sheet { width: number; height: number; numbers: Words[]; spots: Spot[] }

/** From left to right, then from top to bottom. A small picture is not made larger. */
export function planContact(pictures: readonly { width: number; height: number }[]): Sheet {
  const columns = Math.min(COLUMNS, Math.max(1, pictures.length));
  const high = CELL + LINE;
  const at = (n: number) => ({ left: (n % columns) * CELL, top: Math.floor(n / columns) * high });
  return {
    width: columns * CELL, height: Math.ceil(pictures.length / columns) * high,
    numbers: pictures.map((_, n): Words => ({ text: String(n + 1), size: NUMBER, bold: true, left: at(n).left + AIR, top: at(n).top + 4 })),
    spots: pictures.map((picture, n) => {
      const { left, top } = at(n);
      const side = CELL - 2 * AIR;
      const { width, height } = fit(picture.width, picture.height, side);
      return { left: left + ((CELL - width) >> 1), top: top + LINE + AIR + ((side - height) >> 1), width, height };
    }),
  };
}
