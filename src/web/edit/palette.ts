/** The colours a picture is made of: a few that differ well, for a person to take, and what each of them is called. */
import type { Pixels } from '../../shared/types.ts';
import { hexOf, lightOf, rgbOf, type Rgb } from './colour.ts';

/** A colour, and how much of what can be seen has about this colour. */
export interface Used { colour: Rgb; share: number }

/** About so many pixels are looked at: more of them tell nothing new. */
const LOOKS = 120_000;
/** Fainter ones are the edge of an item, or dirt. */
const FAINT = 40;
/** Colours nearer to each other than this are one. Black and white are 441 apart. */
const APART = 46;
/** Less than this share of a picture is a speck, and nobody would look for its colour. */
const SPECK = 0.0008;
const MOST = 9;

const between = (a: Rgb, b: Rgb): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Every colour of a picture in rough steps, the most used first. */
export function coloursOf({ data, width, height }: Pixels): Used[] {
  const sums = new Float64Array(4096 * 4);
  // An odd step does not look at the same few columns again and again.
  const step = (Math.floor((width * height) / LOOKS) | 1) * 4;
  let all = 0;
  for (let i = 0; i < data.length; i += step) {
    const alpha = data[i + 3]!;
    if (alpha <= FAINT) continue;
    const at = ((data[i]! >> 4 << 8) | (data[i + 1]! >> 4 << 4) | (data[i + 2]! >> 4)) * 4;
    sums[at]! += data[i]! * alpha; sums[at + 1]! += data[i + 1]! * alpha; sums[at + 2]! += data[i + 2]! * alpha; sums[at + 3]! += alpha;
    all += alpha;
  }
  const used: Used[] = [];
  for (let at = 0; at < sums.length; at += 4) {
    const weight = sums[at + 3]!;
    if (weight) used.push({ colour: [sums[at]! / weight, sums[at + 1]! / weight, sums[at + 2]! / weight], share: weight / all });
  }
  return used.sort((a, b) => b.share - a.share);
}

/** The few that differ well, out of one or more pictures that count the same, the most used first. */
export function palette(...pictures: Used[][]): string[] {
  const found: { colour: Rgb; share: number }[] = [];
  for (const { colour, share } of pictures.flat().sort((a, b) => b.share - a.share)) {
    const alike = found.find((one) => between(one.colour, colour) <= APART);
    if (alike) alike.share += share; else found.push({ colour, share });
  }
  return found.filter(({ share }) => share > SPECK * pictures.length).sort((a, b) => b.share - a.share).slice(0, MOST).map(({ colour }) => hexOf(colour));
}

/** The one that differs most from the first, which is the main colour: on it a stroke is seen best. */
export function farthest(colours: readonly string[]): string | undefined {
  const far = (hex: string) => between(rgbOf(hex), rgbOf(colours[0]!));
  return colours.reduce<string | undefined>((most, one) => (most === undefined || far(one) > far(most) ? one : most), undefined);
}

/** Where the names of colours begin around the circle, in degrees. What comes before the first is red like the last. */
const HUES: readonly [from: number, name: string][] = [
  [14, 'cam'], [42, 'vàng'], [68, 'xanh lá'], [165, 'xanh ngọc'], [192, 'xanh dương'], [252, 'tím'], [292, 'hồng'], [345, 'đỏ'],
];
/** What a person would call a colour, for those who hear the page. */
export function nameOf(hex: string): string {
  const [red, green, blue] = rgbOf(hex);
  const top = Math.max(red, green, blue);
  const much = top - Math.min(red, green, blue);
  const light = lightOf(red, green, blue) / 255;
  const turn = top === red ? (green - blue) / (much || 1) : top === green ? 2 + (blue - red) / much : 4 + (red - green) / much;
  const hue = (turn * 60 + 360) % 360;
  const is = (from: number, to: number) => hue >= from && hue < to;
  const shade = light > 0.66 && much < 150 ? ' nhạt' : light < 0.3 ? ' đậm' : '';
  if (light < 0.09) return 'đen';
  if (light > 0.93 && much < 16) return 'trắng';
  // Pale orange is cream, dark orange is brown and dark yellow is moss: nobody says otherwise.
  if (is(14, 68) && light > 0.78 && much > 11 && much < 110) return 'kem';
  if (much < 0.16 * top) return `xám${shade}`;
  if (is(8, 48) && light < 0.72 && (top < 186 || much < 0.64 * top)) return `nâu${shade}`;
  if (is(54, 78) && light < 0.6) return `xanh rêu${shade}`;
  if ((hue < 14 || hue >= 330) && light > 0.55) return `hồng${shade}`;
  return `${HUES.findLast(([from]) => hue >= from)?.[1] ?? 'đỏ'}${shade}`;
}
