/** Reads single files out of a zip: skills are handed on like that. Nothing is unpacked onto the disk. */
import { inflateRawSync } from 'node:zlib';

/** What ends a zip, and what stands before the line about each file, there and in front of its bytes. */
const [END, ENTRY, FILE] = [0x06054b50, 0x02014b50, 0x04034b50];
/** Behind the last line there may be a remark this long. */
const REMARK = 65_557;

export interface Zipped { name: string; read(): Buffer }

/** Every file in it, by its path with forward slashes. Null when it is no zip, or one that cannot be read here. `most`: bytes of one file. */
export function filesIn(zip: Buffer, most: number): Zipped[] | null {
  try {
    let end = zip.length - 22;
    while (end >= Math.max(0, zip.length - REMARK) && zip.readUInt32LE(end) !== END) end--;
    if (end < 0 || zip.readUInt32LE(end) !== END) return null;
    const files: Zipped[] = [];
    let at = zip.readUInt32LE(end + 16);
    for (let left = zip.readUInt16LE(end + 10); left > 0; left--) {
      if (zip.readUInt32LE(at) !== ENTRY) return null;
      const [flags, way] = [zip.readUInt16LE(at + 8), zip.readUInt16LE(at + 10)];
      const [packed, size, name, extra, remark, start] = [zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 24), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
      const path = zip.toString('utf8', at + 46, at + 46 + name).replaceAll('\\', '/');
      // One with a password says nothing to anybody here.
      const isOpen = !(flags & 1) && (way === 0 || way === 8) && size <= most;
      if (isOpen && !path.endsWith('/')) files.push({ name: path, read: () => bytesOf(zip, start, packed, way, most) });
      at += 46 + name + extra + remark;
    }
    return files;
  } catch { return null; /* it ends too early, or says of itself what is not so */ }
}

function bytesOf(zip: Buffer, start: number, packed: number, way: number, most: number): Buffer {
  if (zip.readUInt32LE(start) !== FILE) throw new Error('no file begins there');
  const from = start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
  const data = zip.subarray(from, from + packed);
  return way ? inflateRawSync(data, { maxOutputLength: most }) : data;
}
