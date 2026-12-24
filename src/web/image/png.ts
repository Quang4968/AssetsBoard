/** Writes PNG files. A canvas can do it too, but it multiplies colours with alpha on the way, and soft edges lose their colour. */
import type { Pixels } from './pixels.ts';

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });

export async function encodePng(picture: Pixels): Promise<Uint8Array<ArrayBuffer>> {
  const { data, width, height } = picture;
  const solid = isSolid(data);
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([8, solid ? 2 : 6], 8);
  const parts = [chunk('IHDR', header), chunk('IDAT', await squash(picture, solid ? 3 : 4)), chunk('IEND', new Uint8Array(0))];
  const file = new Uint8Array(SIGNATURE.length + parts.reduce((sum, part) => sum + part.length, 0));
  file.set(SIGNATURE);
  let at = SIGNATURE.length;
  for (const part of parts) { file.set(part, at); at += part.length; }
  return file;
}

function isSolid(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return false;
  return true;
}

function chunk(name: string, body: Uint8Array): Uint8Array {
  const all = new Uint8Array(body.length + 12);
  const view = new DataView(all.buffer);
  view.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) all[4 + i] = name.charCodeAt(i);
  all.set(body, 8);
  let crc = -1;
  for (let i = 4; i < all.length - 4; i++) crc = CRC[(crc ^ all[i]!) & 255]! ^ (crc >>> 8);
  view.setUint32(all.length - 4, ~crc);
  return all;
}

/** Filters row by row and packs the result, a few rows at a time so that a large picture does not need its size again. */
async function squash({ data, width, height }: Pixels, bytes: 3 | 4): Promise<Uint8Array> {
  const zip = new CompressionStream('deflate');
  const packed = new Response(zip.readable).arrayBuffer();
  const writer = zip.writable.getWriter();
  const length = width * bytes;
  // One empty pixel in front of each row, so that the first pixel has a left neighbour too.
  let above = new Uint8Array(length + bytes);
  let row = new Uint8Array(length + bytes);
  const rows = 64;
  for (let top = 0; top < height; top += rows) {
    const count = Math.min(rows, height - top);
    const out = new Uint8Array(count * (length + 1));
    for (let y = 0; y < count; y++) {
      for (let from = (top + y) * width * 4, to = bytes; to < row.length; from += 4, to += bytes) for (let c = 0; c < bytes; c++) row[to + c] = data[from + c]!;
      filter(row, above, bytes, out.subarray(y * (length + 1), (y + 1) * (length + 1)));
      [above, row] = [row, above];
    }
    await writer.write(out);
  }
  await writer.close();
  return new Uint8Array(await packed);
}

/** The five filters of the format; the one with the smallest differences packs best. */
function filter(row: Uint8Array, above: Uint8Array, bytes: number, out: Uint8Array): void {
  let none = 0; let sub = 0; let up = 0; let average = 0; let paeth = 0;
  for (let i = bytes; i < row.length; i++) {
    const now = row[i]!;
    const a = row[i - bytes]!;
    const b = above[i]!;
    none += size(now); sub += size(now - a); up += size(now - b); average += size(now - ((a + b) >> 1)); paeth += size(now - nearest(a, b, above[i - bytes]!));
  }
  const sums = [none, sub, up, average, paeth];
  const best = sums.indexOf(Math.min(...sums));
  out[0] = best;
  for (let i = bytes; i < row.length; i++) {
    const a = row[i - bytes]!;
    const b = above[i]!;
    out[i - bytes + 1] = row[i]! - (best === 0 ? 0 : best === 1 ? a : best === 2 ? b : best === 3 ? (a + b) >> 1 : nearest(a, b, above[i - bytes]!));
  }
}

/** A difference wraps around at 256, so 255 is as small as 1. */
function size(difference: number): number { return Math.abs((difference << 24) >> 24); }

/** The Paeth filter: whichever of left, above and corner is nearest to left + above - corner. */
function nearest(left: number, above: number, corner: number): number {
  const a = Math.abs(above - corner);
  const b = Math.abs(left - corner);
  const c = Math.abs(left + above - 2 * corner);
  return a <= b && a <= c ? left : b <= c ? above : corner;
}
