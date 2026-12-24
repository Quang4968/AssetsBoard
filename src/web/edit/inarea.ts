/** What is done with the pixels in a chosen part. Every function here makes a new picture, or none when there is nothing to see in the part. */
import type { Pixels } from '../../shared/types.ts';
import { bounds, crop, withAir } from '../image/pixels.ts';
import { lightOf, tint, type Rgb } from './colour.ts';
import type { Mask } from './look.ts';
import { bodyOf, withRim } from './mask.ts';

/** The part in another colour. Folds and stitches stay as light or dark as they were beside the rest of it. */
export function recoloured(picture: Pixels, part: Mask, colour: Rgb): Pixels | null {
  const { data } = picture;
  let [sum, weight] = [0, 0];
  part.data.forEach((share, i) => {
    const seen = share * data[i * 4 + 3]!;
    if (!seen) return;
    sum += seen * lightOf(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!);
    weight += seen;
  });
  if (!weight) return null;
  const light = lightOf(...colour);
  const made = { ...picture, data: data.slice() };
  withRim(part, part, 1).data.forEach((share, i) => {
    const at = i * 4;
    if (!share || !data[at + 3]) return;
    tint(made.data, at, colour, light, sum / weight);
    if (share < 255) for (let c = at; c < at + 3; c++) made.data[c] = data[c]! + ((made.data[c]! - data[c]!) * share) / 255;
  });
  return made;
}

/** Leaves of every pixel as much as `share` says, of 255. No colour stays under what cannot be seen: it would only make the file larger. */
function thinned(picture: Pixels, share: (i: number) => number): Pixels {
  const { data, width, height } = { ...picture, data: picture.data.slice() };
  for (let i = 0, at = 0; at < data.length; i++, at += 4) {
    data[at + 3] = (data[at + 3]! * share(i)) / 255;
    if (!data[at + 3]) data.fill(0, at, at + 4);
  }
  return { data, width, height };
}

/** The picture without the part, see-through where it was. The second px of its rim still has a tinge of it, which would stay as a thin line. */
export function cleared(picture: Pixels, part: Mask): Pixels | null {
  const { data } = withRim(part, bodyOf(part), 2);
  return data.some((share, i) => share && picture.data[i * 4 + 3]) ? thinned(picture, (i) => 255 - data[i]!) : null;
}

/** The part alone, no larger than it is. */
export function takenOut(picture: Pixels, part: Mask): Pixels | null {
  const { data } = bodyOf(part);
  const made = thinned(picture, (i) => data[i]!);
  const box = bounds(made);
  return box && crop(made, withAir(box));
}
