/** What each tool makes of a pixel under its brush. Sums are made with alpha and divided by it again: so no edge takes colour from what cannot be seen. */
import type { Pixels } from '../../shared/types.ts';
import { lightOf, tint, type Rgb } from './colour.ts';

type Data = Uint8ClampedArray;
/**
 * `was`: the picture when the stroke began, `now`: the one that is made of it. `i`: where the pixel begins in both, `share`: how much of it is
 * covered, above 0 and up to 1. Always made anew from `was`, however often the brush comes by.
 */
export type Ink = (was: Data, now: Data, i: number, share: number, x: number, y: number) => void;

/** The colour changes, alpha stays. What cannot be seen is left alone. */
function stain(was: Data, now: Data, i: number, red: number, green: number, blue: number, share: number): void {
  if (!was[i + 3]) return;
  now[i] = was[i]! + (red - was[i]!) * share;
  now[i + 1] = was[i + 1]! + (green - was[i + 1]!) * share;
  now[i + 2] = was[i + 2]! + (blue - was[i + 2]!) * share;
}
/** One pixel out of two: `under` of what was there, `top` of a colour, both 0 to 1 and together its alpha. */
function mix(was: Data, now: Data, i: number, under: number, red: number, green: number, blue: number, top: number): void {
  const alpha = under + top;
  now[i + 3] = alpha * 255;
  if (!now[i + 3]) return;
  now[i] = (was[i]! * under + red * top) / alpha;
  now[i + 1] = (was[i + 1]! * under + green * top) / alpha;
  now[i + 2] = (was[i + 2]! * under + blue * top) / alpha;
}
/** A colour lies over what was there. */
const over = (was: Data, now: Data, i: number, red: number, green: number, blue: number, share: number): void =>
  mix(was, now, i, (was[i + 3]! / 255) * (1 - share), red, green, blue, share);

/** `isLocked`: only where something is, and as see-through as it is. */
export const colourInk = ([red, green, blue]: Rgb, isLocked: boolean): Ink => {
  const put = isLocked ? stain : over;
  return (was, now, i, share) => put(was, now, i, red, green, blue, share);
};

/** Another colour with the light and shade that is there. `usual`: how light the ground is, see under.ts. */
export function tintInk(colour: Rgb, usual: number): Ink {
  const light = lightOf(...colour);
  const one = new Uint8ClampedArray(4);
  return (was, now, i, share) => {
    one[0] = was[i]!; one[1] = was[i + 1]!; one[2] = was[i + 2]!;
    tint(one, 0, colour, light, usual);
    stain(was, now, i, one[0]!, one[1]!, one[2]!, share);
  };
}

/** Copies the picture as it was from so many whole px to the left and above. */
export function stampInk(dx: number, dy: number, { width, height }: Pixels, isLocked: boolean): Ink {
  const put = isLocked ? stain : over;
  return (was, now, i, share, x, y) => {
    if (x < dx || y < dy || x - dx >= width || y - dy >= height) return;
    const from = ((y - dy) * width + x - dx) * 4;
    if (was[from + 3]) put(was, now, i, was[from]!, was[from + 1]!, was[from + 2]!, (share * was[from + 3]!) / 255);
  };
}

export const eraseInk: Ink = (was, now, i, share) => { now[i + 3] = was[i + 3]! * (1 - share); };

/** Brings pixels back from another picture of the same size, with their alpha. */
export const restoreInk = ({ data }: Pixels): Ink => (was, now, i, share) => {
  if (share < 1) mix(was, now, i, (was[i + 3]! / 255) * (1 - share), data[i]!, data[i + 1]!, data[i + 2]!, (data[i + 3]! / 255) * share);
  else for (let c = i; c < i + 4; c++) now[c] = data[c]!;
};
