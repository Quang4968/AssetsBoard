/** An icon file for Windows out of square PNG files. */
import { decodePng } from '../dev/png.mjs';

/** px. Larger ones are kept as PNG, which Windows takes at any size but some programs expect only of the large ones. */
const PLAIN = 64;

/** The way icons were kept before there was PNG: rows from the bottom, blue first, and behind them a mask that counts for nothing where there is opacity. */
function plain(png) {
  const { data, width, height } = decodePng(png);
  const head = Buffer.alloc(40);
  for (const [at, value] of [[0, 40], [4, width], [8, height * 2], [20, data.length]]) head.writeUInt32LE(value, at);
  for (const [at, value] of [[12, 1], [14, 32]]) head.writeUInt16LE(value, at);
  const rows = Buffer.alloc(data.length);
  for (let y = 0; y < height; y++) rows.set(data.subarray(y * width * 4, (y + 1) * width * 4), (height - 1 - y) * width * 4);
  for (let at = 0; at < rows.length; at += 4) [rows[at], rows[at + 2]] = [rows[at + 2], rows[at]];
  return Buffer.concat([head, rows, Buffer.alloc(Math.ceil(width / 32) * 4 * height)]);
}

/** `pngs`: one for each size, the smallest first. */
export function ico(pngs) {
  const images = pngs.map((png) => { const size = png.readUInt32BE(16); return { size, data: size > PLAIN ? png : plain(png) }; });
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let place = head.length;
  for (const [n, { size, data }] of images.entries()) {
    const at = 6 + n * 16;
    // 256 does not fit into a byte and is written as 0.
    head[at] = head[at + 1] = size % 256;
    for (const [more, value] of [[4, 1], [6, 32]]) head.writeUInt16LE(value, at + more);
    for (const [more, value] of [[8, data.length], [12, place]]) head.writeUInt32LE(value, at + more);
    place += data.length;
  }
  return Buffer.concat([head, ...images.map(({ data }) => data)]);
}
