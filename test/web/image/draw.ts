/** Draws small pictures for the tests. */
import { inflateSync } from 'node:zlib';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { blank } from '../../../src/web/image/pixels.ts';

export type Colour = [red: number, green: number, blue: number];
/** `cover`: how much of a pixel the shape covers, 0 to 1. */
export interface Shape { colour: Colour; alpha: number; cover(x: number, y: number): number }

export const RED: Colour = [200, 40, 40];
export const GREEN: Colour = [40, 160, 60];
export const BLUE: Colour = [50, 70, 200];
export const GOLD: Colour = [210, 160, 40];
export const PINK: Colour = [230, 120, 170];
export const BROWN: Colour = [110, 70, 40];
export const COLOURS = [RED, GREEN, BLUE, GOLD, PINK, BROWN];

const limit = (value: number) => Math.min(1, Math.max(0, value));

export function disc(x: number, y: number, radius: number, colour: Colour, alpha = 1): Shape {
  return { colour, alpha, cover: (u, v) => limit(radius + 0.5 - Math.hypot(u - x, v - y)) };
}
export function box(left: number, top: number, right: number, bottom: number, colour: Colour, alpha = 1): Shape {
  return { colour, alpha, cover: (u, v) => (u >= left && u < right && v >= top && v < bottom ? 1 : 0) };
}
export function ring(x: number, y: number, radius: number, thick: number, colour: Colour): Shape {
  return { colour, alpha: 1, cover: (u, v) => limit(thick / 2 + 0.5 - Math.abs(Math.hypot(u - x, v - y) - radius)) };
}
/** Fades from `alpha` in the middle to nothing at `radius`. */
export function glow(x: number, y: number, radius: number, colour: Colour, alpha: number): Shape {
  return { colour, alpha, cover: (u, v) => limit(1 - Math.hypot(u - x, v - y) / radius) };
}

export function draw(width: number, height: number, shapes: Shape[], background?: Colour): Pixels {
  const picture = blank(width, height);
  const { data } = picture;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      let alpha = background ? 1 : 0;
      const sum = background ? [...background] : [0, 0, 0];
      for (const shape of shapes) {
        const share = shape.cover(x, y) * shape.alpha;
        if (!share) continue;
        for (let c = 0; c < 3; c++) sum[c] = shape.colour[c]! * share + sum[c]! * (1 - share);
        alpha = share + alpha * (1 - share);
      }
      for (let c = 0; c < 3; c++) data[i + c] = alpha ? sum[c]! / alpha : 0;
      data[i + 3] = alpha * 255;
    }
  }
  return picture;
}

/** The faint dirt an image tool leaves where nothing is: alpha 1 or 2 in some odd colour. */
export function withHaze(picture: Pixels): Pixels {
  const { data } = picture;
  for (let i = 0; i < data.length; i += 4) if (!data[i + 3]) data.set([120, 90, 60, (i * 7919) % 3], i);
  return picture;
}

export function pixel({ data, width }: Pixels, x: number, y: number): number[] { return [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)]; }
/** Area, a see-through pixel counts less. */
export function mass({ data }: Pixels): number { let sum = 0; for (let i = 3; i < data.length; i += 4) sum += data[i]!; return sum / 255; }
/** Share of the visible area with nearly this colour. */
export function share(picture: Pixels, colour: Colour): number {
  const { data } = picture;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) if (colour.every((value, c) => Math.abs(value - data[i + c]!) < 24)) sum += data[i + 3]! / 255;
  return sum / mass(picture);
}

/** Reads a PNG as encodePng writes it. `filters`: every filter of the format it uses. */
export function decodePng(file: Uint8Array): Pixels & { colours: number; filters: Set<number> } {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const [width, height, colours] = [view.getUint32(16), view.getUint32(20), file[25] === 2 ? 3 : 4];
  // The pixels follow the 8 bytes of the signature and the 25 of the header.
  const raw = inflateSync(file.subarray(41, 41 + view.getUint32(33)));
  const picture = blank(width, height);
  const line = width * colours + 1;
  const filters = new Set<number>();
  for (let y = 0; y < height; y++) {
    filters.add(raw[y * line]!);
    for (let i = 1; i < line; i++) {
      const [left, up] = [i > colours ? raw[y * line + i - colours]! : 0, y ? raw[(y - 1) * line + i]! : 0];
      const corner = y && i > colours ? raw[(y - 1) * line + i - colours]! : 0;
      const guess = left + up - corner;
      const paeth = [left, up, corner].reduce((best, value) => (Math.abs(guess - value) < Math.abs(guess - best) ? value : best));
      raw[y * line + i]! += [0, left, up, (left + up) >> 1, paeth][raw[y * line]!]!;
    }
    for (let x = 0; x < width; x++) {
      const from = y * line + 1 + x * colours;
      picture.data.set([...raw.subarray(from, from + colours), 255].slice(0, 4), (y * width + x) * 4);
    }
  }
  return { ...picture, colours, filters };
}
