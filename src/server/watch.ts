/**
 * Notices what others do in `asset-board/`: the agent, Git, another window. fs.watch says at once where to look. It misses
 * things on network drives and in a storm of events, so everything is also looked at every few seconds.
 */
import { watch, type FSWatcher } from 'node:fs';
import { basename } from 'node:path';
import { isSafeName } from '../core/ids.ts';
import { thingOf, type Thing } from './changes.ts';
import { codeOf, isMissing } from './errors.ts';

/** Files of boards and styles are looked at every so many times only: there are many of them, and they change by hand or by Git. */
const SELDOM = 5;

export interface Listeners {
  /** Without a name: any of them. */
  inbox(slug?: string): void;
  files(thing?: Thing): void;
  lock(): void;
}

export interface Watch {
  /** Starts watching as soon as there is a folder to watch. */
  open(): void;
  stop(): void;
}

/** `every`: ms between two looks. */
export function createWatch(home: string, on: Listeners, log: (line: string) => void, every = 2000): Watch {
  let watcher: FSWatcher | null = null;
  let trouble = '';
  let looks = 0;
  let stopped = false;

  function notice(name: string | null): void {
    const parts = (name ?? '').split(/[\\/]/);
    const [area, id, folder, file] = parts;
    if (area === '.lock') { on.lock(); return; }
    // An event without a name, or for the folder itself, says that anything may have changed.
    if (!area || ([basename(home), 'boards', 'styles'].includes(area) && !id)) { on.lock(); on.files(); on.inbox(); return; }
    if ((area !== 'boards' && area !== 'styles') || !isSafeName(id!)) return;
    // A folder that came, went or moved speaks for all that is in it.
    const whole = !folder || (area === 'boards' && ['items', 'requests'].includes(folder) && !file);
    if (whole || thingOf(parts.join('/'))) on.files(`${area}/${id}`);
    if (area === 'boards' && (!folder || (folder === 'inbox' && !file?.startsWith('.') && !file?.endsWith('.tmp')))) on.inbox(id);
  }

  function lost(error: unknown): void {
    const why = codeOf(error) || String(error);
    if (why !== trouble) log(`fs.watch stopped (${why}), looking every ${every} ms`);
    trouble = why;
    watcher?.close();
    watcher = null;
  }

  function open(): void {
    if (watcher || stopped) return;
    try { watcher = watch(home, { recursive: true, persistent: false }, (_, name) => notice(name)); }
    catch (error) { if (!isMissing(error)) lost(error); return; }
    watcher.on('error', lost);
    // Whatever happened before counts too: another server may have made the folder.
    notice(null);
  }

  const timer = setInterval(() => { open(); on.inbox(); if (++looks % SELDOM === 0) on.files(); }, every);
  timer.unref();
  return { open, stop() { stopped = true; clearInterval(timer); watcher?.close(); watcher = null; } };
}
