/** Tells the pages when files they show changed, after a moment of quiet, and never the one page that changed them itself. */
import type { Queue } from '../core/queue.ts';
import { BOARD_EXT } from '../shared/types.ts';
import { LAYOUT_FILE } from './boards.ts';
import { markText, type Disk, type Mark } from './disk.ts';
import type { Events } from './events.ts';

const QUIET = 300;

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
  failed(error: unknown): void;
}

export function createChanges({ disk, queue, events, things, using, brought, failed }: ChangesParts): Changes {
  /** The files the pages have seen, and the version of each. */
  const known = new Map<Thing, Map<string, string>>();
  const restless = new Map<Thing, { timer?: NodeJS.Timeout; pages: Set<string> }>();
  let stopped = false;

  async function scan(thing: Thing): Promise<Map<string, string>> {
    if (!thing) return new Map((await things()).map((one) => [one, '']));
    const files = new Map<string, string>();
    await Promise.all([thing, `${thing}/items`, `${thing}/requests`].map(async (folder) => {
      const marks = await disk.marks(folder.split('/'), (name) => thingOf(`${folder}/${name}`) === thing);
      for (const [name, mark] of marks) files.set(`${folder}/${name}`, markText(mark));
    }));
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
    const outside = before ? !same(before, now) : pages.size === 0;
    if (!outside && !pages.size) return;
    if (outside && thing && now.size) await brought(thing);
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
    const entry = restless.get(thing) ?? { pages: new Set<string>() };
    restless.set(thing, entry);
    clearTimeout(entry.timer);
    if (!stopped) entry.timer = setTimeout(() => { queue(() => settle(thing)).catch(failed); }, QUIET);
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
      if (!thing) { known.delete(path as Thing); known.get('')?.delete(path); return; }
      if (!mark) { known.get(thing)?.delete(path); return; }
      known.get(thing)?.set(path, markText(mark));
      known.get('')?.set(thing, '');
    },
    stop() { stopped = true; for (const { timer } of restless.values()) clearTimeout(timer); },
  };
}

/** What a page shows of this file, or null. Pictures and texts for the agent are not followed. */
export function thingOf(path: string): Thing | null {
  const [area, id, folder, file, ...rest] = path.split('/');
  if (!id || !folder || rest.length) return null;
  if (area === 'styles') return folder === 'style.json' && file === undefined ? `styles/${id}` : null;
  const shown = file === undefined ? folder.endsWith(BOARD_EXT) || folder === LAYOUT_FILE : ['items', 'requests'].includes(folder) && file.endsWith('.json') && !file.startsWith('.');
  return area === 'boards' && shown ? `boards/${id}` : null;
}

const same = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([path, mark]) => b.get(path) === mark);
