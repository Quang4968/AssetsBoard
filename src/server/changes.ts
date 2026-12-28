/** Tells the pages when files they show changed, after a moment of quiet, and never the one page that changed them itself. */
import type { Queue } from '../core/queue.ts';
import { BOARD_EXT } from '../shared/types.ts';
import { LAYOUT_FILE } from './boards.ts';
import { markText, type Disk, type Mark } from './disk.ts';
import type { Events } from './events.ts';

const QUIET = 300;
/** ms. While a cloud drive brings one picture after the other there is no quiet for minutes, and what others change is to be seen all the same. */
const LONGEST = 2000;
/**
 * In place of the version of a picture of a style: what is in it never changes, only whether it is there. To look at the date of three hundred files every ten seconds
 * is too much on a drive that is far away.
 */
const THERE = 'there';
/** The same of a file that nobody could read: it is never what a look finds. */
const HELD = 'held';

/** What is followed as one: "boards/do-choi" with its items and requests, "styles/mem", or "" for which boards and styles there are. */
export type Thing = '' | `${'boards' | 'styles'}/${string}`;

export interface Changes {
  /** Remembers how the files are, before a page first reads or changes them. */
  track(thing: Thing): Promise<void>;
  /** Has a page of this server read it? */
  knows(thing: Thing): boolean;
  /** A page changed this through the server. */
  by(thing: Thing, page: string): void;
  /** Something may have touched these files; without a name, any that a page has read. */
  touched(thing?: Thing): void;
  /** The server wrote this file, or moved it away (null). */
  wrote(path: string, mark: Mark | null): void;
  /** This file could not be opened. With every look it is tried again, for once it is free it is the same as before. */
  held(path: string): void;
  /** A page gets this list of the pictures of a board that are missing now. */
  gave(thing: Thing, files: string[]): void;
  stop(): void;
}

export interface ChangesParts {
  disk: Disk;
  /** The one all writes go through, so files are never compared in the middle of a write. */
  queue: Queue;
  events: Events;
  /** Every board and style of the project. */
  things(): Promise<Thing[]>;
  /** The boards drawn in a style: they are what an event can name. */
  using(styleId: string): Promise<string[]>;
  /** Somebody else changed this, and the pages will hear of it when this is done. */
  brought(thing: Thing): Promise<void>;
  /** Pictures that this needs and that are not there, sorted. Null when nobody can say. */
  lacking(thing: Thing): Promise<string[] | null>;
  failed(error: unknown): void;
}

export function createChanges({ disk, queue, events, things, using, brought, lacking, failed }: ChangesParts): Changes {
  /** The files the pages have seen, and the version of each. */
  const known = new Map<Thing, Map<string, string>>();
  /** The missing pictures the pages know of. */
  const lack = new Map<Thing, string>();
  const restless = new Map<Thing, { timer?: NodeJS.Timeout; since: number; pages: Set<string> }>();
  let stopped = false;

  async function scan(thing: Thing): Promise<Map<string, string>> {
    if (!thing) return new Map((await things()).map((one) => [one, '']));
    const files = new Map<string, string>();
    await Promise.all([thing, `${thing}/items`, `${thing}/requests`].map(async (folder) => {
      const marks = await disk.marks(folder.split('/'), (name) => thingOf(`${folder}/${name}`) === thing);
      for (const [name, mark] of marks) files.set(`${folder}/${name}`, markText(mark));
    }));
    if (thing.startsWith('styles/')) {
      // A folder that nobody may look into keeps nobody from the style itself.
      const names = await disk.names(...thing.split('/'), 'refs').catch(() => []);
      for (const path of names.map((name) => `${thing}/refs/${name}`)) if (isRef(path)) files.set(path, THERE);
    }
    return files;
  }

  async function settle(thing: Thing): Promise<void> {
    const pages = restless.get(thing)?.pages ?? new Set();
    restless.delete(thing);
    const before = known.get(thing);
    const now = await scan(thing);
    if (before) known.set(thing, now);
    const all = known.get('');
    // One that came or went from outside.
    if (thing && all && all.has(thing) !== now.size > 0) stir('');
    // What no page has read is not compared, but the list of boards may name it.
    let outside = before ? !same(before, now) : pages.size === 0;
    if (outside && thing && now.size) {
      await brought(thing);
      // A file that is held is still held, and nothing else has changed.
      if (before && same(before, now)) outside = false;
    }
    // Only now it is known which pictures are needed. A board that is gone lacks nothing.
    if (now.size && lack.has(thing)) {
      const files = (await lacking(thing))?.join('\n') ?? lack.get(thing)!;
      if (files !== lack.get(thing)) { lack.set(thing, files); outside = true; }
    }
    if (!outside && !pages.size) return;
    for (const slug of await slugsOf(thing)) {
      events.send({ type: 'changed', slug }, (page) => outside || pages.size > 1 || !pages.has(page));
    }
  }

  /** The boards to load again. An empty one stands for the project alone. */
  async function slugsOf(thing: Thing): Promise<string[]> {
    const [area, id = ''] = thing.split('/');
    const slugs = area === 'styles' ? await using(id) : [id];
    return slugs.length ? slugs : [''];
  }

  function stir(thing: Thing): Set<string> {
    const entry = restless.get(thing) ?? { since: performance.now(), pages: new Set<string>() };
    restless.set(thing, entry);
    clearTimeout(entry.timer);
    if (!stopped) entry.timer = setTimeout(() => { queue(() => settle(thing)).catch(failed); }, Math.min(QUIET, Math.max(0, entry.since + LONGEST - performance.now())));
    return entry.pages;
  }

  return {
    async track(thing) { if (!known.has(thing)) known.set(thing, await scan(thing)); },
    knows: (thing) => known.has(thing),
    by(thing, page) { stir(thing).add(page); },
    touched(thing) { for (const one of thing ? [thing] : known.keys()) stir(one); },
    wrote(path, mark) {
      const thing = thingOf(path);
      // A whole board that was moved to the trash, or nothing a page shows.
      if (!thing) { known.delete(path as Thing); lack.delete(path as Thing); known.get('')?.delete(path); return; }
      if (!mark) { known.get(thing)?.delete(path); return; }
      known.get(thing)?.set(path, isRef(path) ? THERE : markText(mark));
      known.get('')?.set(thing, '');
    },
    held(path) { const thing = thingOf(path); if (thing) known.get(thing)?.set(path, HELD); },
    gave(thing, files) {
      const next = files.join('\n');
      const last = lack.get(thing);
      lack.set(thing, next);
      // The other pages were given another list. This one reads once more with them.
      if (last !== undefined && last !== next) stir(thing).add('');
    },
    stop() { stopped = true; for (const { timer } of restless.values()) clearTimeout(timer); },
  };
}

/** A picture of a style. Git may write the list of them first, and a page would take all of them for lost until something else changes. */
const isRef = (path: string): boolean => /^styles\/[^/]+\/refs\/[^./][^/]*\.png$/i.test(path);

/** What a page shows of this file, or null. Texts for the agent are not followed, and of the pictures of a board only whether they are there, see `lacking`. */
export function thingOf(path: string): Thing | null {
  const [area, id, folder, file, ...rest] = path.split('/');
  if (!id || !folder || rest.length) return null;
  if (area === 'styles') return (['style.json', 'library.json'].includes(folder) && file === undefined) || isRef(path) ? `styles/${id}` : null;
  const shown = file === undefined ? folder.endsWith(BOARD_EXT) || folder === LAYOUT_FILE : ['items', 'requests'].includes(folder) && file.endsWith('.json') && !file.startsWith('.');
  return area === 'boards' && shown ? `boards/${id}` : null;
}

const same = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([path, mark]) => b.get(path) === mark);
