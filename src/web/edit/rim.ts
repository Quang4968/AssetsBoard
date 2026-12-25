/**
 * The px just beside a part that the wand chose, and those of a thin line inside of it: the wand stops short of them. With their old colour they would
 * stand there as a line. With their own colour turned many would do so as well, in a colour that neither side has. It depends on what a px is:
 * - a mix of the part and of something else takes on as much of the change as there is of the part in it,
 * - the part in another light, which is a fold, a glint or a thin outline, changes as it would by itself,
 * - anything else is a thing of its own and stays, however thin it is: a stitch, a dot, the glint on what lies beside the part.
 */
import type { Pixels } from '../../shared/types.ts';
import { recolour, type Shift } from './adjust.ts';
import { lightOf } from './colour.ts';
import type { Mask } from './look.ts';
import { grown } from './mask.ts';

/** So many px around it one looks for the part, and for what lies beyond. */
const NEAR = 3;
/** With less alpha than this a px tells no colour. */
const FAINT = 24;
/** Two sides nearer to each other than this are one thing in another light, or one that a lasso cut through: there the soft edge of the area does it. */
const SAME = 48;
/** So far apart two colours are still alike, as with the wand. Twice as far they are not at all. */
const ALIKE = 28;
/** A colour that lies no farther than this from the grey of the same light has no hue to speak of. */
const PLAIN = 24;

type Colour = number[];

/** `mixed`: how much of the change of the part a px takes on, `lit`: how much of the one that its own colour would go through, both 0 to 1. */
export interface Rim {
  at: number[];
  mixed: number[];
  lit: number[];
  /** In one row the colour of the part in each of the px, and that of the px itself. */
  part: Pixels;
  own: Pixels;
}

/** `byHand`: what a person had outlined before the wand did something to it. That edge is where they wanted it, and as soft. */
export function rimOf({ data, width, height }: Pixels, mask: Mask, byHand: Mask | null = null): Rim {
  const rim = grown(mask).data;
  const drawn = byHand && grown(byHand).data;
  const colourOf = (i: number): Colour => [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!];
  const [at, mixed, lit, parts, owns]: [number[], number[], number[], number[], number[]] = [[], [], [], [], []];
  for (let i = 0; i < rim.length; i++) {
    if (!rim[i] || mask.data[i] === 255 || !data[i * 4 + 3] || (drawn?.[i] && byHand!.data[i] !== 255)) continue;
    const [x, y] = [i % width, Math.floor(i / width)];
    // Red, green, blue and how many.
    const [inside, beyond] = [[0, 0, 0, 0], [0, 0, 0, 0]];
    const [others, further] = [[i], [] as number[]];
    for (let v = Math.max(0, y - NEAR); v <= Math.min(height - 1, y + NEAR); v++) {
      for (let u = Math.max(0, x - NEAR); u <= Math.min(width - 1, x + NEAR); u++) {
        const one = v * width + u;
        if (data[one * 4 + 3]! < FAINT) continue;
        if (rim[one] && mask.data[one] !== 255) { others.push(one); continue; }
        const side = rim[one] ? inside : beyond;
        for (let n = 0; n < 3; n++) side[n]! += data[one * 4 + n]!;
        side[3]!++;
        if (side === beyond) further.push(one);
      }
    }
    if (!inside[3]) continue;
    const [own, near] = [colourOf(i), meanOf(inside)];
    const far = beyond[3] ? meanOf(beyond) : null;
    if (far && Math.hypot(...near.map((one, n) => one - far[n]!)) < SAME) continue;
    const [mix, light, part] = far ? beside(own, near, far, () => further.map(colourOf)) : within(own, near, others.map(colourOf));
    at.push(i);
    mixed.push(mix);
    lit.push(light);
    parts.push(...part, 255);
    owns.push(...own, 255);
  }
  const row = (colours: number[]): Pixels => ({ data: Uint8ClampedArray.from(colours), width: at.length, height: 1 });
  return { at, mixed, lit, part: row(parts), own: row(owns) };
}

const meanOf = ([red, green, blue, many]: number[]): Colour => [red! / many!, green! / many!, blue! / many!];

/**
 * What a px between the part and another thing is: how much it is a mix of the two, times the share of the part, how much it is the part in another
 * light, and the colour of the part in it.
 */
function beside(own: Colour, near: Colour, far: Colour, further: () => Colour[]): [mixed: number, lit: number, part: Colour] {
  const share = shareOf(own, near, far);
  const fits = alike(own, near.map((one, n) => share * one + (1 - share) * far[n]!));
  const outline = (1 - fits) * kinship(own, near);
  // A glint can lie on either side of the edge, so it stays. And an outline that goes on beyond the rim would be cut lengthwise.
  const isGlint = lightOf(own[0]!, own[1]!, own[2]!) > lightOf(near[0]!, near[1]!, near[2]!);
  return [fits * share, isGlint || !outline ? 0 : outline * (1 - Math.max(...further().map((one) => alike(own, one)))), partIn(own, near, far, share)];
}

/** The same with nothing beyond it: at the edge of the picture, or in a thin line inside of the part. What the line is one sees where it is least like the part. */
function within(own: Colour, near: Colour, others: Colour[]): [mixed: number, lit: number, part: Colour] {
  const middle = others.reduce((most, one) => (apart(one, near) > apart(most, near) ? one : most));
  const light = kinship(middle, near);
  const share = shareOf(own, near, middle);
  return [(1 - light) * share, light, partIn(own, near, middle, share)];
}

/** The part as it is in a px that is not quite the mix of the two: as much darker or lighter as the px is. */
const partIn = (own: Colour, near: Colour, other: Colour, share: number): Colour =>
  own.map((one, n) => Math.min(255, Math.max(0, near[n]! + one - share * near[n]! - (1 - share) * other[n]!)));

const apart = (one: Colour, other: Colour): number => Math.max(Math.abs(one[0]! - other[0]!), Math.abs(one[1]! - other[1]!), Math.abs(one[2]! - other[2]!));
const alike = (one: Colour, other: Colour): number => Math.min(1, Math.max(0, 2 - apart(one, other) / ALIKE));

/** How much a colour looks like the part in another light: darker it goes down with the light, lighter it goes up towards white, see `tint`. */
function kinship(own: Colour, part: Colour): number {
  const [light, usual] = [own, part].map(([red, green, blue]) => lightOf(red!, green!, blue!)) as [number, number];
  const there = part.map((one) => (light < usual ? (one * light) / usual : Math.min(255, one + light - usual)));
  // A thread that is nearer to plain grey than to that has a colour of its own, only a faint one.
  const isFaint = apart(own, there) - apart(own, [light, light, light]);
  return alike(own, there) * Math.min(1, Math.max(0, 1 - isFaint / 2)) * sameHue(own, part);
}

/** 1 for two colours of one hue, 0 when they lie in different directions from grey. */
function sameHue(one: Colour, other: Colour): number {
  const [a, b] = [one, other].map((colour) => colour.map((part) => part - lightOf(colour[0]!, colour[1]!, colour[2]!))) as [Colour, Colour];
  const [long, wide] = [Math.hypot(...a), Math.hypot(...b)];
  if (long < PLAIN || wide < PLAIN) return 1;
  const together = a.reduce((sum, part, n) => sum + part * b[n]!, 0) / (long * wide);
  return Math.min(1, Math.max(0, (together - 0.8) * 10));
}

/** Where a colour lies on the way from `far` to `near`. */
function shareOf(colour: Colour, near: Colour, far: Colour): number {
  const way = near.map((one, n) => one - far[n]!);
  const long = way.reduce((sum, one) => sum + one * one, 0);
  const share = colour.reduce((sum, one, n) => sum + (one - far[n]!) * way[n]!, 0);
  return long ? Math.min(1, Math.max(0, share / long)) : 1;
}

/** The change that `recolour` makes for the part, for its rim. */
export function recolourRim({ data }: Pixels, to: Uint8ClampedArray, shift: Shift, { at, mixed, lit, part, own }: Rim): void {
  const after = (row: Pixels): Uint8ClampedArray => {
    const now = row.data.slice();
    recolour(row, now, shift, null, { left: 0, top: 0, right: row.width, bottom: 1 });
    return now;
  };
  const [parts, owns] = [after(part), after(own)];
  for (const [k, i] of at.entries()) {
    for (let n = 0; n < 3; n++) {
      const c = k * 4 + n;
      to[i * 4 + n] = data[i * 4 + n]! + mixed[k]! * (parts[c]! - part.data[c]!) + lit[k]! * (owns[c]! - own.data[c]!);
    }
  }
}
