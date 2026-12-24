/** The files of the build that a page needs. The server's own code is not among them. */
import { createHash } from 'node:crypto';
import { readdir, readFile, realpath } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';
import { codeOf, isMissing } from './errors.ts';

const SERVED = ['web', 'core', 'shared'];
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

/** A name for all that a page is made of: another one after an update. */
export async function programOf(dist: string): Promise<string> {
  const hash = createHash('sha256');
  for (const folder of SERVED) for (const name of (await readdir(join(dist, folder), { recursive: true }).catch(() => [])).sort()) {
    if (extname(name) in TYPES) hash.update(name).update(await readFile(join(dist, folder, name)));
  }
  return hash.digest('hex').slice(0, 12);
}

/** Null when there is no such file, or when it is not for a page. */
export async function readPage(dist: string, parts: string[]): Promise<{ type: string; data: Buffer } | null> {
  const type = TYPES[extname(parts.at(-1) ?? '').toLowerCase()];
  if (!type || !SERVED.includes(parts[0]!)) return null;
  try {
    const [root, place] = await Promise.all([realpath(dist), realpath(join(dist, ...parts))]);
    // After following links it must still be in one of the three folders.
    if (!SERVED.includes(relative(root, place).split(sep)[0]!)) return null;
    return { type, data: await readFile(place) };
  } catch (error) { if (isMissing(error) || codeOf(error) === 'EISDIR') return null; throw error; }
}
