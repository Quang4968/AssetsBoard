/**
 * The folder where the chat agent leaves its pictures, and painting.ts those of ChatGPT. A picture is announced when it is all there: the same size and time
 * in two looks, and an end that fits its kind. One that does not get there is announced as broken after a while, so that
 * nobody waits for it in vain. The image tool also writes a hidden file there that names people; hidden files are never
 * listed, opened or served.
 */
import { open } from 'node:fs/promises';
import { isSafeName } from '../core/ids.ts';
import { createQueue } from '../core/queue.ts';
import type { InboxFile } from '../shared/types.ts';
import { markText, type Disk, type Mark } from './disk.ts';
import { isMissing } from './errors.ts';
import { HEAD, isComplete, PICTURE_LIMIT, TAIL } from './pictures.ts';
import { sleep } from './tasks.ts';

/** Between the two looks. */
const APART = 400;

export const isInboxName = (name: string): boolean => isSafeName(name) && /\.(png|jpe?g|webp|error\.txt)$/i.test(name);
export const isReason = (name: string): boolean => /\.error\.txt$/i.test(name);

export interface Inbox {
  /** The finished files of one inbox, and the broken ones. */
  list(slug: string): Promise<InboxFile[]>;
  /** Looks for finished files that were not announced yet, in one inbox or in all of them. */
  look(slug?: string): void;
  stop(): void;
}

/**
 * `found`: false when the file cannot be handed over now; it is offered again at the next look. `patience`: after so many ms
 * without a change nobody is writing a file any more.
 */
export function createInbox(
  disk: Disk, found: (slug: string, file: InboxFile) => Promise<boolean>, failed: (error: unknown) => void, patience = 45_000,
): Inbox {
  interface Seen { mark: string; since: number; told: boolean; failed?: boolean }
  const boxes = new Map<string, Map<string, Seen>>();
  const timers = new Map<string, NodeJS.Timeout>();
  const turn = createQueue();
  let stopped = false;

  const files = (slug: string) => disk.marks(['boards', slug, 'inbox'], isInboxName);

  async function isFinished(slug: string, name: string): Promise<boolean> {
    const place = await disk.find(['boards', slug, 'inbox', name]);
    if (!place) return false;
    const file = await open(place.path, 'r');
    try {
      const { size } = await file.stat();
      if (isReason(name)) return size > 0;
      if (size > PICTURE_LIMIT) return false;
      const head = Buffer.alloc(Math.min(HEAD, size)); const tail = Buffer.alloc(Math.min(TAIL, size));
      await file.read(head, 0, head.length, 0);
      await file.read(tail, 0, tail.length, size - tail.length);
      return isComplete(head, tail, size);
    } finally { await file.close(); }
  }

  /** What a page may hear of a file. Null: somebody may still be writing it. `since`: when it was first seen as it is now. */
  async function judge(slug: string, name: string, mark: Mark, since = performance.now()): Promise<InboxFile | null> {
    const finished = await isFinished(slug, name);
    const now = await disk.find(['boards', slug, 'inbox', name]);
    // Written since it was listed: the next look finds it as it is now.
    if (!now || markText(now.mark) !== markText(mark)) return null;
    const file = { file: name, ...mark };
    if (finished) return file;
    // The clock that gave the file its time may be another one than ours.
    return Math.max(Date.now() - mark.modified, performance.now() - since) > patience ? { ...file, broken: true } : null;
  }

  async function lookAt(slug: string): Promise<void> {
    if (stopped) return;
    const box = boxes.get(slug) ?? new Map<string, Seen>();
    boxes.set(slug, box);
    const now = await files(slug);
    for (const name of box.keys()) if (!now.has(name)) box.delete(name);
    let soon = false;
    for (const [name, mark] of now) {
      const seen = box.get(name);
      if (seen?.mark !== markText(mark)) { box.set(name, { mark: markText(mark), since: performance.now(), told: false }); soon = true; continue; }
      if (seen.told) continue;
      if (performance.now() - seen.since < APART) { soon = true; continue; }
      // One file that cannot be opened must not hold up the others.
      try { const file = await judge(slug, name, mark, seen.since); seen.told = file !== null && await found(slug, file); }
      catch (error) { if (!seen.failed && !isMissing(error)) failed(error); seen.failed = true; }
    }
    if (soon && !stopped) { clearTimeout(timers.get(slug)); timers.set(slug, setTimeout(() => look(slug), APART)); }
  }

  async function lookEverywhere(): Promise<void> {
    const slugs = (await disk.list('boards')).filter((entry) => entry.isFolder).map(({ name }) => name);
    for (const slug of boxes.keys()) if (!slugs.includes(slug)) boxes.delete(slug);
    for (const slug of slugs) await lookAt(slug);
  }

  function look(slug?: string): void { turn(() => (slug ? lookAt(slug) : lookEverywhere())).catch(failed); }

  return {
    look,
    async list(slug) {
      let now = await files(slug);
      // Files that just came or are still growing get their second look here.
      if ([...now.values()].some(({ modified }) => Math.abs(Date.now() - modified) < APART)) {
        await sleep(APART);
        const before = now;
        now = new Map([...await files(slug)].filter(([name, mark]) => { const old = before.get(name); return old && markText(old) === markText(mark); }));
      }
      const finished: InboxFile[] = [];
      for (const [name, mark] of now) {
        try { const file = await judge(slug, name, mark); if (file) finished.push(file); } catch (error) { if (!isMissing(error)) failed(error); }
      }
      return finished.sort((a, b) => a.modified - b.modified || (a.file < b.file ? -1 : 1));
    },
    stop() { stopped = true; for (const timer of timers.values()) clearTimeout(timer); timers.clear(); },
  };
}
