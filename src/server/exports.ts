/**
 * The export folder of a board. People polish their pictures right there, so what they made is never written over. A list beside
 * the pictures says what the board wrote into each file: one that holds something else was changed by hand.
 */
import { oneName } from '../core/ids.ts';
import { HOME } from '../shared/types.ts';
import { EXPORT_LIST, type Disk } from './disk.ts';
import { JSON_LIMIT, type Mend } from './json.ts';
import { versionOf } from './seen.ts';

export interface Exports {
  /** `from`: the picture and the way it was exported. See Api.putExport. */
  put(slug: string, file: string, png: Buffer, from: string): Promise<{ changed: boolean; kept: boolean; moved: boolean; path: string }>;
  /** Moves a file to the trash. */
  drop(slug: string, file: string): Promise<void>;
  /** Clears the list when Git left a conflict in it. */
  look(slug: string): Promise<void>;
}

/** What the board wrote into a file, and a hash of it. A file has two lines when two people exported it before they shared their work. */
interface Line { file: string; from: string; hash: string }

/** Git does not share the overview, see .gitignore. */
const isOverview = (file: string) => /^tong-quan-/i.test(file);

/** Whatever else is there, like the marks of a conflict in Git, is no line. */
const parse = (text: string): Line[] => text.split(/\r?\n/).flatMap((line) => {
  const [file, from, hash, ...rest] = line.split('\t');
  return file && from !== undefined && hash && /^[\w-]{43}$/.test(hash) && !rest.length ? [{ file, from, hash }] : [];
});
/** In a fixed order, with an empty line between two files: so Git can join the exports of two people. */
const textOf = (lines: Line[]): string => [...new Set(lines.map(({ file, from, hash }) => `${file}\t${from}\t${hash}\n`))].sort().join('\n');

export function createExports(disk: Disk, mend: Mend): Exports {
  /** The overviews this server wrote. In the list they would be taken for those of the other machines. */
  const drawn = new Map<string, Line[]>();
  const listOf = (slug: string) => ['exports', slug, EXPORT_LIST];
  const read = async (slug: string) => (await disk.read(listOf(slug), JSON_LIMIT))?.toString('utf8') ?? '';
  const linesFor = async (slug: string, file: string) => (isOverview(file) ? drawn.get(slug) ?? [] : parse(await read(slug)));
  async function note(slug: string, file: string, before: Line[], now: Line[]): Promise<void> {
    if (isOverview(file)) drawn.set(slug, now);
    else if (textOf(now) !== textOf(before)) await disk.write(listOf(slug), textOf(now));
  }

  return {
    async put(slug, file, png, from) {
      const all = await linesFor(slug, file);
      const lines = all.filter((line) => oneName(line.file) === oneName(file));
      const there = (await disk.list('exports', slug)).filter(({ name, isFolder }) => !isFolder && oneName(name) === oneName(file)).map(({ name }) => name);
      const exact = there.find((name) => name.normalize('NFC') === file.normalize('NFC'));
      const old = there.length ? await disk.read(['exports', slug, exact ?? there[0]!], Infinity) : null;
      // No tab and no new line: they part the list.
      const origin = from.replace(/[\s\p{Cc}]+/gu, ' ').trim();

      const isEqual = old?.equals(png) === true;
      const isOurs = old !== null && lines.some(({ hash }) => hash === versionOf(old));
      const known = lines.find((line) => line.from === origin);
      const isMade = old !== null && !isEqual && !isOurs;
      const kept = isMade && known !== undefined;
      // Written over, a file would keep the capitals it has. What a person made is never written over.
      for (const name of there) if (name !== exact || !(isEqual || isOurs || kept)) await disk.trash(['exports', slug, name]);
      if (!exact || !(isEqual || kept)) await disk.write(['exports', slug, file], kept ? old : png);
      // Last: a file without its line is only taken for one that a person made.
      const line = kept ? { ...known, file } : { file, from: origin, hash: versionOf(png) };
      await note(slug, file, all, [...all.filter((one) => !lines.includes(one)), line]);
      return { changed: !kept && !(exact && isEqual), kept, moved: isMade && !kept && !(isOverview(file) && !lines.length), path: [HOME, 'exports', slug, file].join('/') };
    },
    async drop(slug, file) {
      await disk.trash(['exports', slug, file]);
      const all = await linesFor(slug, file);
      await note(slug, file, all, all.filter((line) => oneName(line.file) !== oneName(file)));
    },
    async look(slug) {
      const text = await read(slug);
      if (/^<{7}(\s|$)/m.test(text)) await mend(listOf(slug), textOf(parse(text)));
    },
  };
}
