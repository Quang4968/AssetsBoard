/**
 * Which version of each file a page has: the one it was sent or wrote last. A page may only write over that version, for
 * what another window or Git did meanwhile would be lost without a word.
 */
import { createHash } from 'node:crypto';

/** Versions of files by their path. */
export type Versions = Map<string, string>;

/** By what is in it: a file that Git wrote anew with the same text is still the same. */
export const versionOf = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('base64url');

/** An answer on its way to a page. */
export interface Reading {
  /** The files that are in it. */
  versions: Versions;
  /** The page has it. */
  arrived(): void;
}

export interface Seen {
  /** The page asks for all there is below `place`. */
  reading(page: string, place: string): Reading;
  /** The page wrote this version of a file, or moved the file away (null). */
  wrote(page: string, path: string, version: string | null): void;
  /** The version the page has; null: for all it knows there is no such file. */
  version(page: string, path: string): string | null;
  forget(page: string): void;
}

/** `at` puts what a page read and what it wrote in one order. */
interface Known { version: string | null; at: number }

export function createSeen(): Seen {
  const pages = new Map<string, Map<string, Known>>();
  let clock = 0;
  const filesOf = (page: string): Map<string, Known> => {
    const files = pages.get(page) ?? new Map<string, Known>();
    pages.set(page, files);
    return files;
  };
  return {
    reading(page, place) {
      const at = ++clock;
      const versions: Versions = new Map();
      return {
        versions,
        arrived() {
          const files = filesOf(page);
          // What the page wrote since then is newer than what was on its way.
          const note = (path: string, version: string | null) => { if ((files.get(path)?.at ?? 0) < at) files.set(path, { version, at }); };
          for (const path of files.keys()) if (path.startsWith(place) && !versions.has(path)) note(path, null);
          for (const [path, version] of versions) note(path, version);
        },
      };
    },
    wrote(page, path, version) { filesOf(page).set(path, { version, at: ++clock }); },
    version: (page, path) => pages.get(page)?.get(path)?.version ?? null,
    forget(page) { pages.delete(page); },
  };
}
