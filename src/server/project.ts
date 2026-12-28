/** One project: its files, who may write them, and the news about them. Knows nothing of HTTP. */
import { open, stat } from 'node:fs/promises';
import { basename, sep } from 'node:path';
import { createQueue } from '../core/queue.ts';
import type { BoardFull, Id, Project } from '../shared/types.ts';
import { createBoards, type Boards } from './boards.ts';
import { createChanges, thingOf, type Thing } from './changes.ts';
import type { ChatGpt } from './chatgpt.ts';
import { createDisk, type Disk } from './disk.ts';
import { answerTo, codeOf, isMissing, Refusal } from './errors.ts';
import { createEvents, type Events } from './events.ts';
import { createExports, type Exports } from './exports.ts';
import { createInbox, type Inbox } from './inbox.ts';
import { createJson } from './json.ts';
import { createLock, type LockTimes } from './lock.ts';
import { createPainting, type Painting } from './painting.ts';
import { createSeen, type Versions } from './seen.ts';
import { createStyles, type Styles } from './styles.ts';
import { patiently } from './tasks.ts';
import { createWatch } from './watch.ts';

/** A page that asks for something. */
export interface Reader {
  /** Its id. */
  page: string;
  /** Calls back once the whole answer has left for the page. Never, when there is none or the page is gone. */
  sent(then: () => void): void;
}

type Sets = Pick<Project, 'styles' | 'libraries' | 'unread' | 'lost'>;

export interface OpenProject {
  disk: Disk;
  boards: Boards;
  styles: Styles;
  inbox: Inbox;
  exports: Exports;
  events: Events;
  /** Null when ChatGPT is not to be asked here. */
  painting: Painting | null;
  /** The same one, for words. */
  chatgpt: ChatGpt | null;
  summary(reader: Reader): Promise<Omit<Project, 'reports' | 'writes'>>;
  load(reader: Reader, slug: string): Promise<BoardFull>;
  /** The same for the server itself, with the styles, their libraries, and which of their pictures are not there. */
  read(slug: string): Promise<{ full: BoardFull } & Sets>;
  /** The same without a board. */
  sets(): Promise<Sets>;
  /** Every change goes through here: one at a time, and only while this server has the lock. */
  change<T>(run: () => Promise<T>): Promise<T>;
  /** The same for a change of something pages show: the others hear of it. */
  changeThing<T>(page: string, thing: Thing, run: () => Promise<T>): Promise<T>;
  createBoard(reader: Reader, name: string, styleId: Id | null): Promise<BoardFull>;
  /** May this server write? */
  writer(): Promise<boolean>;
  stop(): Promise<void>;
}

/**
 * `keep`: ms for which a page that left may still come back or send its last changes. `chatgpt`: makes the one who draws; it is handed what to call when
 * something about it is another now.
 */
export function openProject(
  folder: string, about: Pick<Project, 'readKey' | 'opens' | 'usual'>, log: (line: string) => void, keep = 600_000, lockTimes?: LockTimes, chatgpt?: (changed: () => void) => ChatGpt,
): OpenProject {
  const queue = createQueue();
  const seen = createSeen();
  const events = createEvents((page) => { setTimeout(() => { if (!events.has(page)) seen.forget(page); }, keep).unref(); });
  /** For work nobody waits for. */
  const failed = (error: unknown) => log(`background: ${codeOf(error) || (error instanceof Error && error.stack) || error} ${answerTo(error).sentence}`);
  const disk = createDisk(folder, (path, mark) => changes.wrote(path, mark));
  const json = createJson(disk, seen, mend, (path) => changes.held(path));
  const exports = createExports(disk, mend);
  const boards = createBoards(disk, json, exports);
  const styles = createStyles(disk, json, log);
  const things = async () => [...(await boards.slugs()).map((slug) => `boards/${slug}` as const), ...(await styles.ids()).map((id) => `styles/${id}` as const)];
  const changes = createChanges({ disk, queue, events, things, using: boards.using, brought: readThrough, lacking, failed });
  const inbox = createInbox(disk, async (slug, file) => {
    // The page that has the board open takes the picture in, which is a write: of two windows only the one with the lock may
    // hear of it. A window with another board open does not take the lock for it.
    const mine = await (changes.knows(`boards/${slug}`) ? lock.take() : lock.check());
    if (mine) events.send({ type: 'inbox', slug, file });
    return mine;
  }, failed);
  let own: ChatGpt | null = null;
  const painting = chatgpt ? paint(chatgpt) : null;
  // Whoever still draws keeps the project, also while nobody looks at it: another window would have the same pictures drawn, and nobody could stop these.
  const isInUse = (ms: number) => events.recently(ms) || (painting?.pictures() ?? 0) > 0;
  const lock = createLock(disk.home, (writer) => { events.send({ type: 'writer', writer }); if (!writer) painting?.letGo(); look(); }, log, lockTimes, isInUse);
  const watch = createWatch(disk.home, {
    inbox: look,
    // Without a page only what is named: the person may be in the Git window just now.
    files: (thing) => { if (thing || events.any()) changes.touched(thing); },
    lock: () => { lock.check().catch(failed); },
  }, log);
  let stopped: Promise<void> | null = null;
  function read(slug: string): ReturnType<OpenProject['read']> { return queue(async () => ({ full: await boards.load(slug, new Map()), ...await setsIn(new Map()) })); }
  /** All that is below `styles/`. In one reading: what is not in it counts as gone for the page, see seen.ts. */
  async function setsIn(versions: Versions): Promise<Sets> {
    const [list, { libraries, unread }] = [await styles.list(versions), await styles.libraries(versions)];
    return { styles: list, libraries, unread, lost: await styles.lost(list, libraries, boards.along()) };
  }
  function paint(make: NonNullable<typeof chatgpt>): Painting {
    const tell = () => events.send({ type: 'painter', painter: it.painter() });
    own = make(() => { tell(); it.heard(); });
    const it = createPainting({
      chatgpt: own, changed: tell, failed, log, why: (error) => answerTo(error).sentence,
      read,
      inbox: async (slug) => (await disk.list('boards', slug, 'inbox')).map(({ name }) => name),
      find: async (place) => {
        const found = await disk.find(place);
        if (!found) return null;
        // Windows tells size and time of a file that somebody else holds. Only the opening fails.
        try { await patiently(async () => { await (await open(found.path, 'r')).close(); }); } catch (error) { if (isMissing(error)) return null; throw error; }
        return found.path;
      },
      // Like the agent it needs no lock for that: whoever has it takes the picture in. In turn, or it would make the folder of a board anew that is being removed.
      put: (slug, file, data) => queue(async () => {
        try { await boards.mustExist(slug); } catch (error) {
          if (!(error instanceof Refusal && error.status === 404)) throw error;
          // With the whole project away, e.g. on a disk that is asleep, it is no use to look for a board.
          await stat(disk.home);
          return false;
        }
        await disk.write(['boards', slug, 'inbox', file], data);
        look(slug);
        return true;
      }),
    });
    return it;
  }

  /** Both versions of a file that Git could not join take the place of its conflict: then the person only has to commit. */
  async function mend(parts: string[], text: string): Promise<void> {
    const path = parts.join('/');
    try {
      // Otherwise the window that may write does it.
      if (!(await lock.take())) return;
      await disk.ignore();
      await disk.write(parts, text);
      log(`joined both versions of ${path}`);
      const thing = thingOf(path);
      // Pages that have not heard of what Git did would not hear of it any more.
      if (thing) changes.by(thing, '');
    } catch (error) { failed(error); }
  }

  /** Reading a file is enough to mend it. This reads what no page may be showing. */
  async function readThrough(thing: Thing): Promise<void> {
    const [area, id = ''] = thing.split('/');
    try { await (area === 'boards' ? boards.load(id, new Map()) : setsIn(new Map())); } catch (error) { failed(error); }
  }

  /** Only boards are followed in this. */
  async function lacking(thing: Thing): Promise<string[] | null> {
    const [area, id = ''] = thing.split('/');
    return area === 'boards' ? boards.lacking(id) : null;
  }

  /** Without a page there is nobody to tell; the first one that comes makes the server look. */
  function look(slug?: string): void { if (events.any() && !stopped) inbox.look(slug); }

  function change<T>(run: () => Promise<T>): Promise<T> {
    return queue(async () => {
      if (stopped) throw new Refusal(503, 'Asset Board đang đóng nên thay đổi này chưa lưu.');
      await disk.open();
      if (!(await lock.take())) throw lock.refusal();
      await disk.ignore();
      watch.open();
      return run();
    });
  }

  /** Reads for a page, which knows these versions as soon as it has them. Only in the queue: a write in between would mix two versions. */
  async function give<T>({ page, sent }: Reader, place: string, read: (versions: Versions) => Promise<T>): Promise<T> {
    const { versions, arrived } = seen.reading(page, place);
    const answer = await read(versions);
    sent(arrived);
    return answer;
  }
  async function giveBoard(reader: Reader, slug: string): Promise<BoardFull> {
    const full = await give(reader, `boards/${slug}/`, (versions) => boards.load(slug, versions));
    changes.gave(`boards/${slug}`, full.missing.map(({ file }) => file));
    return full;
  }

  watch.open();
  // Git may have been at work while no server ran. One after the other, so that nobody waits for all of them.
  void (async () => { for (const thing of await things()) if (!stopped) await queue(() => readThrough(thing)); })().catch(failed);
  return {
    disk, boards, styles, inbox, exports, events, painting, chatgpt: own, change, read, sets: () => queue(() => setsIn(new Map())),
    writer: () => lock.check(),
    async summary(reader) {
      const [sets, list] = await queue(async () => {
        await changes.track('');
        for (const id of await styles.ids()) await changes.track(`styles/${id}`).catch(failed);
        return [await give(reader, 'styles/', setsIn), await boards.summaries()] as const;
      });
      return { root: folder.split(sep).join('/'), name: basename(folder) || folder, boards: list, ...sets, writer: await lock.check(), ...about, paints: painting !== null };
    },
    load: (reader, slug) => queue(async () => {
      await changes.track(`boards/${slug}`);
      return giveBoard(reader, slug);
    }),
    changeThing: (page, thing, run) => change(async () => {
      await changes.track(thing);
      // Also after a failure: part of it may have been written.
      try { return await run(); } finally { changes.by(thing, page); }
    }),
    createBoard: (reader, name, styleId) => change(async () => {
      const slug = await boards.create(reader.page, name, styleId);
      await changes.track(`boards/${slug}`);
      changes.by(`boards/${slug}`, reader.page);
      return giveBoard(reader, slug);
    }),
    stop() {
      stopped ??= (async () => {
        watch.stop(); changes.stop(); inbox.stop(); events.stop();
        await painting?.stop();
        await queue(async () => { /* what has begun is finished */ });
        await lock.release();
      })();
      return stopped;
    },
  };
}
