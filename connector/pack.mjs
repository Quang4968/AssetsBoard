/**
 * Packs the connector the way the Claude app takes it: a plain zip with manifest.json in front, see https://github.com/modelcontextprotocol/mcpb. The same files give the
 * same bytes each time.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const FILES = ['manifest.json', 'icon.png', 'server/index.cjs'];
/** 1 January 2026 at midnight, and a plain file that everybody may read, the way a zip writes both. */
const [DAY, PLAIN] = [((2026 - 1980) << 9) | (1 << 5) | 1, (0o100644 << 16) >>> 0];

export const pack = () => zip(FILES.map((name) => ({ name, data: readFileSync(join(import.meta.dirname, name)) })));

/** `files`: name and data of each, in this order. The names are plain letters. */
export function zip(files) {
  const [bodies, list] = [[], []];
  let at = 0;
  for (const { name, data } of files) {
    const packed = deflateRawSync(data, { level: 9 });
    // Stands in front of the file, and once more in the list behind all of them.
    const about = Buffer.alloc(26);
    [20, 0, 8, 0, DAY].forEach((value, n) => about.writeUInt16LE(value, n * 2));
    [crc32(data), packed.length, data.length].forEach((value, n) => about.writeUInt32LE(value, 10 + n * 4));
    about.writeUInt16LE(name.length, 22);
    const place = Buffer.alloc(14);
    [PLAIN, at].forEach((value, n) => place.writeUInt32LE(value, 6 + n * 4));
    list.push(Buffer.from('PK\x01\x02\x14\x03'), about, place, Buffer.from(name));
    bodies.push(Buffer.from('PK\x03\x04'), about, Buffer.from(name), packed);
    at += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(18);
  [files.length, files.length].forEach((value, n) => end.writeUInt16LE(value, 4 + n * 2));
  [Buffer.concat(list).length, at].forEach((value, n) => end.writeUInt32LE(value, 8 + n * 4));
  return Buffer.concat([...bodies, ...list, Buffer.from('PK\x05\x06'), end]);
}
