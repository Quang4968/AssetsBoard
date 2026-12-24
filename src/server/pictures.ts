/** What a picture file really is, and whether all of it is there. Looks at the bytes, never at the name. */

export type PictureType = 'image/png' | 'image/jpeg' | 'image/webp';

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const JPEG = Buffer.from('ffd8ff', 'hex');
const IEND = Buffer.from('0000000049454e44ae426082', 'hex');

/** The largest picture that is taken, from the page or from the inbox. */
export const PICTURE_LIMIT = 40 * 1024 * 1024;
/** Enough of the start and the end of a file for the functions below. */
export const HEAD = 16;
export const TAIL = 4096;

export function pictureType(head: Buffer): PictureType | null {
  if (head.subarray(0, PNG.length).equals(PNG)) return 'image/png';
  if (head.subarray(0, JPEG.length).equals(JPEG)) return 'image/jpeg';
  return head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : null;
}

/** False for a file that someone is still writing. */
export function isComplete(head: Buffer, tail: Buffer, size: number): boolean {
  switch (pictureType(head)) {
    case 'image/png': return tail.includes(IEND);
    case 'image/jpeg': {
      let end = tail.length;
      while (end > 2 && tail[end - 1] === 0) end--;
      return tail[end - 2] === 0xff && tail[end - 1] === 0xd9;
    }
    case 'image/webp': return size >= head.readUInt32LE(4) + 8;
    default: return false;
  }
}
