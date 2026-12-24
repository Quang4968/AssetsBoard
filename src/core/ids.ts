import type { Id } from '../shared/types.ts';
import { fold } from './text.ts';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const SLUG_LENGTH = 40;
/** Names Windows keeps for devices, also with an extension: con, NUL.png, com1 .txt. */
const RESERVED = /^(con(in\$|out\$)?|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³]) *(\.|$)/i;

const byChance = (signs: string, count: number): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(count)), (byte) => signs[byte % signs.length]).join('');

/** 10 characters, a-z and 0-9, starting with a letter. Works in the page and in Node (crypto.getRandomValues). */
export const newId = (): Id => newLetters(1) + byChance(`${LETTERS}0123456789`, 9);
export const newLetters = (count: number): string => byChance(LETTERS, count);

/**
 * File and folder name from what a person typed: no accents (đ becomes d), a-z 0-9 and '-', at most 40 characters, never empty,
 * never a name Windows reserves, not in `taken` (adds -2, -3...).
 */
export function slugify(name: string, taken: Iterable<string> = []): string {
  const used = new Set(Array.from(taken, (other) => other.toLowerCase()));
  const base = plainSlug(name) || 'khong-ten';
  for (let n = 1; ; n++) {
    const end = n > 1 ? `-${n}` : '';
    const slug = base.slice(0, SLUG_LENGTH - end.length).replace(/-$/, '') + end;
    if (!used.has(slug) && !RESERVED.test(slug)) return slug;
  }
}

/** The same letters without the promises: may be empty or a reserved name. For a part of a longer file name. */
export function plainSlug(name: string): string {
  return fold(name).replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-/, '').slice(0, SLUG_LENGTH).replace(/-$/, '');
}

/**
 * True when `name` can be one file or folder name on macOS and Windows: no separator, no control or reserved character,
 * no leading dot, no trailing dot or space, not reserved, 1 to 120 characters.
 */
export function isSafeName(name: string): boolean {
  return name.length > 0 && name.length <= 120 && !/[\p{Cc}\p{Cs}<>:"/\\|?*]/u.test(name) && !/^\.|[. ]$/.test(name) && !RESERVED.test(name);
}

/** Windows and macOS take two names that differ only in this for one file. */
export const oneName = (file: string): string => file.normalize('NFC').toLowerCase();

/** A picture with one part outlined, for a request that is about that part only. The part itself lies beside it, under a name of its own. */
export const outlineFile = (id: string): string => `vung-${id}.png`;
export const isOutline = (file: string): boolean => /^vung-.*\.png$/i.test(file);
export const insideOf = (outline: string): string => outline.replace(/\.png$/, '-trong.png');
