/** The two keys of a running server. Neither is ever written to a file or a log. */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export interface Keys {
  /** Opens everything. Travels in the part of the page's address after `#` and in the Authorization header. */
  token: string;
  /** Opens pictures and events only: it stands in addresses, which end up in more places than a header. */
  readKey: string;
  isToken(header: string | undefined): boolean;
  isReadKey(value: string | null): boolean;
  /** The line without the keys, should one ever have slipped in. */
  hide(line: string): string;
}

/** `token`: the one of an earlier run, which then opens everything again. */
export function createKeys(token = randomBytes(32).toString('base64url')): Keys {
  // Anything shorter could be guessed.
  if (!/^[\w-]{43}$/.test(token)) throw new Error('token: not the one of an earlier run');
  const readKey = createHmac('sha256', token).update('asset-board: pictures and events').digest('base64url');
  return {
    token, readKey,
    isToken: (header) => same(/^Bearer (\S+)$/i.exec(header ?? '')?.[1], token),
    isReadKey: (value) => same(value, readKey),
    // The address of the page holds the key in other letters.
    hide: (line) => line.replaceAll(token, '***').replaceAll(readKey, '***').replace(/#ikame=[\w=-]+/g, ''),
  };
}

/** Takes the same time whatever is wrong with `given`, its length included. */
function same(given: string | null | undefined, right: string): boolean {
  const [a, b] = [given ?? '', right].map((text) => createHash('sha256').update(text).digest());
  return timingSafeEqual(a!, b!);
}
