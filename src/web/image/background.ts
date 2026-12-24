/** Removes a plain background from a picture without transparency. */
import type { Pixels } from './pixels.ts';
import { HAZE } from './pixels.ts';

type Colour = [red: number, green: number, blue: number];

/** Largest difference in one colour that still counts as the background: noise of a JPG, a slight shade. */
const NEAR = 12;
/** Share of the outermost pixels that must have the background's colour. Items may cover the rest. */
const PLAIN = 0.75;
/** Marks of a pixel: the background, then the first and the second pixel of an item seen from outside. Not marked: inside an item. */
const [OUTSIDE, FIRST, SECOND] = [1, 2, 3];

/**
 * Clears the background from the border inwards, so a white item stays white and a closed gap stays filled.
 * The edge of an item becomes soft, without the background's colour in it. Null when the border is not plain.
 */
export function removePlain(picture: Pixels): Pixels | null {
  const { width, height } = picture;
  const made = { data: picture.data.slice(), width, height };
  const border = outermost(width, height);
  const back = middleColour(made, border);
  const marks = new Uint8Array(width * height);
  const outside = new Int32Array(width * height);
  let count = 0;
  const enter = (i: number) => {
    if (marks[i] || (made.data[i * 4 + 3]! > HAZE && difference(made, i, back) > NEAR)) return;
    marks[i] = OUTSIDE;
    outside[count++] = i;
  };
  border.forEach(enter);
  if (count < PLAIN * border.length) return null;
  for (let n = 0; n < count; n++) {
    const i = outside[n]!;
    if (i % width) enter(i - 1);
    if ((i + 1) % width) enter(i + 1);
    if (i >= width) enter(i - width);
    if (i < width * (height - 1)) enter(i + width);
  }

  const ring = (behind: Iterable<number>, mark: number) => {
    const found: number[] = [];
    for (const i of behind) for (const next of around(i, width, height)) if (!marks[next]) { marks[next] = mark; found.push(next); }
    return found;
  };
  const first = ring(outside.subarray(0, count), FIRST);
  const second = ring(first, SECOND);
  soften(made, second, SECOND, marks, back);
  soften(made, first, FIRST, marks, back);
  for (let n = 0; n < count; n++) made.data.fill(0, outside[n]! * 4, outside[n]! * 4 + 4);
  return made;
}

/** A pixel at the edge is a mix of the background and the item behind it: works out how much of each, and takes the background out. */
function soften(picture: Pixels, edge: number[], mark: number, marks: Uint8Array, back: Colour): void {
  const { data, width, height } = picture;
  const changed: [pixel: number, share: number][] = [];
  for (const i of edge) {
    // Colour of the item behind, as a difference from the background.
    let red = 0; let green = 0; let blue = 0; let weight = 0;
    for (const j of around(i, width, height)) {
      if (marks[j] && marks[j]! <= mark) continue;
      const alpha = data[j * 4 + 3]!;
      red += (data[j * 4]! - back[0]) * alpha; green += (data[j * 4 + 1]! - back[1]) * alpha; blue += (data[j * 4 + 2]! - back[2]) * alpha;
      weight += alpha;
    }
    // Nothing behind it: noise of a JPG when it is pale, a line one or two pixels wide when it is not.
    if (!weight) { if (difference(picture, i, back) <= 3 * NEAR) changed.push([i, 0]); continue; }
    const strength = (red * red + green * green + blue * blue) / weight;
    // An item in nearly the background's colour: nothing to tell the two apart by.
    if (strength < 3 * NEAR * NEAR * weight) continue;
    const share = ((data[i * 4]! - back[0]) * red + (data[i * 4 + 1]! - back[1]) * green + (data[i * 4 + 2]! - back[2]) * blue) / strength;
    if (share < 0.95) changed.push([i, Math.max(0, share)]);
  }
  for (const [i, share] of changed) {
    for (let c = 0; c < 3; c++) data[i * 4 + c] = share ? back[c]! + (data[i * 4 + c]! - back[c]!) / share : 0;
    data[i * 4 + 3]! *= share;
  }
}

function difference({ data }: Pixels, i: number, back: Colour): number {
  return Math.max(Math.abs(data[i * 4]! - back[0]), Math.abs(data[i * 4 + 1]! - back[1]), Math.abs(data[i * 4 + 2]! - back[2]));
}

function outermost(width: number, height: number): number[] {
  const list: number[] = [];
  for (let x = 0; x < width; x++) list.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) list.push(y * width, y * width + width - 1);
  return list;
}

function middleColour({ data }: Pixels, pixels: number[]): Colour {
  const seen = pixels.filter((i) => data[i * 4 + 3]! > HAZE);
  const middle = (c: number) => seen.map((i) => data[i * 4 + c]!).sort((a, b) => a - b)[seen.length >> 1] ?? 255;
  return [middle(0), middle(1), middle(2)];
}

/** The neighbours of a pixel, corners included. */
function around(i: number, width: number, height: number): number[] {
  const x = i % width;
  const y = (i - x) / width;
  const list: number[] = [];
  for (let v = Math.max(0, y - 1); v <= Math.min(height - 1, y + 1); v++) {
    for (let u = Math.max(0, x - 1); u <= Math.min(width - 1, x + 1); u++) if (u !== x || v !== y) list.push(v * width + u);
  }
  return list;
}
