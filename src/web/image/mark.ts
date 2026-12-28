/** Letters that stand for just these pixels: the same picture has the same name on every machine, and comes into a library once. */
import type { Pixels } from './pixels.ts';

/** So many bits that two of some million pictures never get the same ones. crypto.subtle is not there on every page that a host shows. */
const DIGITS = 20;

/** One round for each pixel in three rows of 32 bits, each with odd numbers of its own. */
export function markOf({ data, width, height }: Pixels): string {
  let [a, b, c] = [0x9e3779b9 ^ width, 0x85ebca6b ^ height, 0xc2b2ae35 ^ Math.imul(width, 31) ^ height];
  const pixels = new Uint32Array(data.buffer, data.byteOffset, width * height);
  for (const pixel of pixels) {
    a = Math.imul(a ^ pixel, 0x01000193) ^ (b >>> 13);
    b = Math.imul(b ^ pixel, 0x5bd1e995) ^ (c >>> 15);
    c = Math.imul(c + pixel, 0x2c1b3c6d) ^ (a >>> 11);
  }
  return [mixed(a ^ c), mixed(b ^ a), mixed(c ^ Math.imul(b, 0x297a2d39))].map((one) => one.toString(16).padStart(8, '0')).join('').slice(0, DIGITS);
}

/** Every bit of it moves every other one. */
function mixed(one: number): number {
  let x = one ^ (one >>> 16);
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}
