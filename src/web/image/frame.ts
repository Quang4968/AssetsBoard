/** A picture that comes in by hand, and a picture that leaves for the game. */
import type { Pixels } from './pixels.ts';
import { bounds, crop, hasTransparency, withAir } from './pixels.ts';
import { fit, resize } from './resize.ts';

/** Trimmed when its background is see-through, then at most `longest` px. Null when there is nothing to see on it. */
export function tidy(picture: Pixels, longest: number): Pixels | null {
  let cut = picture;
  if (hasTransparency(picture)) {
    const found = bounds(picture);
    if (!found) return null;
    const { left, top, right, bottom } = withAir(found);
    cut = crop(picture, { left: Math.max(0, left), top: Math.max(0, top), right: Math.min(picture.width, right), bottom: Math.min(picture.height, bottom) });
  }
  const { width, height } = fit(cut.width, cut.height, longest);
  return resize(cut, width, height);
}

/** `size`: longest side of the result. `margin`: empty border of the square, in percent of its side. The picture itself never grows. */
export function framed(picture: Pixels, { size, square, margin }: { size: number | null; square: boolean; margin: number }): Pixels {
  const share = square ? 1 - (2 * Math.min(Math.max(margin, 0), 45)) / 100 : 1;
  const side = Math.round(size ?? Math.ceil(Math.max(picture.width, picture.height) / share));
  const { width, height } = fit(picture.width, picture.height, side * share);
  const small = resize(picture, width, height);
  if (!square) return small;
  const left = Math.floor((side - width) / 2);
  const top = Math.floor((side - height) / 2);
  return crop(small, { left: -left, top: -top, right: side - left, bottom: side - top });
}
