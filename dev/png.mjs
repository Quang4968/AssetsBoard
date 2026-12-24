// Writes a PNG from raw pixels and reads one, without any package.
import { deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });

function crc(data) {
  let sum = ~0;
  for (let i = 0; i < data.length; i++) sum = TABLE[(sum ^ data[i]) & 255] ^ (sum >>> 8);
  return ~sum >>> 0;
}

function chunk(type, data) {
  const all = Buffer.alloc(data.length + 12);
  all.writeUInt32BE(data.length, 0);
  all.write(type, 4, 'latin1');
  all.set(data, 8);
  all.writeUInt32BE(crc(all.subarray(4, data.length + 8)), data.length + 8);
  return all;
}

/** `rgba`: 4 bytes per pixel, row after row. */
export function encodePng(rgba, width, height) {
  const line = width * 4;
  if (!(width > 0 && height > 0) || rgba.length !== line * height) throw new Error(`${rgba.length} bytes are not ${width} x ${height} pixels`);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8 bits, colour with alpha
  // Each row starts with the number of its filter, 0 for none.
  const rows = Buffer.alloc((line + 1) * height);
  for (let y = 0; y < height; y++) rows.set(rgba.subarray(y * line, (y + 1) * line), y * (line + 1) + 1);
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Colour with or without alpha, 8 bits each: the pictures of a board and what most programs write. */
export function decodePng(file) {
  const [width, height, bytes] = [file.readUInt32BE(16), file.readUInt32BE(20), { 2: 3, 6: 4 }[file[25]]];
  if (!file.subarray(0, 8).equals(SIGNATURE) || file[24] !== 8 || !bytes || file[28]) throw new Error('only PNG files with 8 bits, in colour and not interlaced');
  const parts = [];
  for (let at = 8; at < file.length; at += file.readUInt32BE(at) + 12) if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + file.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(parts));
  const data = new Uint8Array(width * height * 4).fill(255);
  const line = width * bytes;
  let above = new Uint8Array(line);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)];
    const row = raw.subarray(y * (line + 1) + 1, (y + 1) * (line + 1));
    for (let i = 0; i < line; i++) {
      const [a, b, c] = [i < bytes ? 0 : row[i - bytes], above[i], i < bytes ? 0 : above[i - bytes]];
      const [toA, toB, toC] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)];
      row[i] += [0, a, b, (a + b) >> 1, toA <= toB && toA <= toC ? a : toB <= toC ? b : c][filter];
      data[(y * width + Math.floor(i / bytes)) * 4 + (i % bytes)] = row[i];
    }
    above = row;
  }
  return { data, width, height };
}
