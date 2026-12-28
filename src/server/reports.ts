/**
 * Tells whoever makes this app what people decide in it and what goes wrong, if the person at this machine agreed to that. The rows go to a web app
 * (drive/nhan.gs) that adds them to a sheet. What waits to be sent lies in a folder of this program, outside of the project: a machine without a line sends it
 * another day.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { release } from 'node:os';
import { join } from 'node:path';
import { newId, newLetters } from '../core/ids.ts';
import { createQueue } from '../core/queue.ts';
import type { Report, Reports } from '../shared/types.ts';

export interface ReportsOptions {
  /** The web app that takes the rows. Default: the one in the package.json of the build. Without any nothing is told and nobody is asked. */
  address?: string;
  /** A folder of this program alone. Whatever else runs on this machine with the same one asks the person only once. */
  folder: string;
  /** Default: the one of Node, which knows nothing of a proxy that the system has. */
  fetch?: typeof fetch;
}

export interface Reporting {
  state(): Reports;
  /** The person agrees, or does not any more: then what waits is thrown away. */
  agree(isOn: boolean): Promise<void>;
  /** Kept and sent only when the person has agreed. */
  tell(reports: Report[]): void;
  /** Something went wrong in this program and not on the page. */
  failed(what: string, error: unknown): void;
  /** What is still in memory is on the disk by then. It is sent when the program runs again. */
  stop(): Promise<void>;
}

interface Parts extends ReportsOptions {
  address: string;
  version: string;
  /** Name of the project. */
  project: string;
  /** Takes out of a text what is nobody's business, see private.ts. */
  hide(text: string): string;
  log(line: string): void;
  times?: Times;
}
/** ms: until what is told lies on the disk, between two calls, and between two tries while nobody answers. The last one repeats. */
export interface Times { keep: number; every: number; again: number[]; patience: number }
const TIMES: Times = { keep: 3000, every: 60_000, again: [60_000, 300_000, 900_000, 3_600_000], patience: 30_000 };

/** Rows in one call. The web app takes 500. */
const MOST = 200;
/** Files that wait. A machine that never gets a line does not fill its disk. */
const ROOM = 400;
const LONGEST = 3000;
/** The same thing that goes wrong again and again is told so often, until the program starts anew. A picture that could not be drawn is another one each time. */
const [OFTEN, PICTURES] = [3, 20];
/** Names of pictures, names by chance and numbers make another text of the very same trouble. A cloud drive may take away a thousand files one by one. */
const alike = (text = ''): string => text.replace(/[\w-]+\.png|[0-9a-f]{6,}|\d+/gi, '#');
const WORDS = ['what', 'board', 'item', 'code', 'style', 'artist', 'words', 'more', 'shown', 'cause', 'doing'] as const;
const NUMBERS = ['count', 'after'] as const;
const SYSTEMS: Record<string, string> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };

export function createReports({ address, folder, version, project, hide, log, fetch: ask = fetch, times = TIMES }: Parts): Reporting {
  const file = join(folder, 'settings.json');
  const waiting = join(folder, 'waiting');
  const session = newLetters(6);
  // Electron knows the number that people know. Node only has the one of the core below it.
  const number = (process as { getSystemVersion?(): string }).getSystemVersion?.() ?? release();
  // Windows 11 calls itself 10.0 as well: only the last part tells.
  const system = `${SYSTEMS[process.platform] ?? process.platform} ${process.platform === 'win32' && Number(number.split('.')[2]) >= 22_000 ? `11 (${number})` : number}`;
  const inTurn = createQueue();
  const often = new Map<string, number>();
  /** What was told already, by whichever window, see Report.once. */
  const told = new Set<string>();
  /** Until its file can be written. */
  let own: Reports = { machine: newLetters(5).toUpperCase(), isOn: null };
  /** A no holds at once, also when it cannot be written down. */
  let isRefused = false;
  let rows: Record<string, unknown>[] = [];
  let keeping: NodeJS.Timeout | undefined;
  let sending: NodeJS.Timeout | undefined;
  let tries = 0;
  let stopped = false;
  /** Whoever closes the program does not wait for an answer that is on its way. The rows are sent once more then. */
  let cut = new AbortController();

  /** Read each time: another window of this program may have asked the person by now. */
  function settings(): Reports {
    if (isRefused) return { ...own, isOn: false };
    try {
      const { machine, isOn } = JSON.parse(readFileSync(file, 'utf8')) as Partial<Reports>;
      if (typeof machine === 'string' && machine) return (own = { machine, isOn: typeof isOn === 'boolean' ? isOn : null });
    } catch { /* the first start */ }
    // Nothing that goes wrong in here may be told in here again.
    try { write(own); } catch (error) { log(`reports: no place for them, ${error}`); }
    return own;
  }
  function write(next: Reports): void {
    own = next;
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(next));
    renameSync(`${file}.tmp`, file);
  }

  function tell(reports: Report[]): void {
    const { isOn, machine } = settings();
    if (!isOn || stopped) return;
    for (const report of reports) {
      if (typeof report.once === 'string') { if (told.has(report.once)) continue; told.add(report.once); }
      const words = WORDS.flatMap((key) => (typeof report[key] === 'string' && report[key] ? [[key, hide(report[key]).slice(0, LONGEST)]] : []));
      const numbers = NUMBERS.flatMap((key) => (Number.isFinite(report[key]) ? [[key, report[key]]] : []));
      const row = { ...Object.fromEntries([...words, ...numbers]) as Report, kind: report.kind === 'error' ? 'error' : 'decision', at: report.at };
      if (row.kind === 'error') {
        const same = alike(`${row.what} ${row.shown} ${row.cause}`);
        often.set(same, (often.get(same) ?? 0) + 1);
        if (often.get(same)! > (row.item ? PICTURES : OFTEN)) continue;
      }
      rows.push({ id: newId(), machine, session, version, system, project: hide(project), ...row });
    }
    if (rows.length >= MOST) void keep(); else keeping ??= setTimeout(() => void keep(), times.keep);
  }

  /** One file for each handful: whole or not there, and two programs never write into the same. */
  function keep(): Promise<void> {
    clearTimeout(keeping);
    keeping = undefined;
    return inTurn(async () => {
      const those = rows;
      rows = [];
      // Another window of this program may have heard a no meanwhile.
      if (!those.length || !settings().isOn) return;
      try {
        await mkdir(waiting, { recursive: true });
        // Whoever turns down a whole board at once decides about hundreds of pictures, and the web app takes only so many in one call.
        for (let n = 0; n < those.length; n += MOST) {
          const path = join(waiting, `${Date.now().toString(36)}-${String(n / MOST).padStart(3, '0')}-${newLetters(6)}.json`);
          await writeFile(`${path}.tmp`, JSON.stringify(those.slice(n, n + MOST)));
          await rename(`${path}.tmp`, path);
        }
      } catch (error) {
        log(`reports: not kept, ${error}`);
        // Just when the disk is full there is something to tell.
        rows = [...those, ...rows].slice(-MOST);
        if (!stopped) keeping ??= setTimeout(() => void keep(), times.every).unref();
      }
      soon(times.every);
    });
  }

  function soon(ms: number): void { if (!stopped) sending ??= setTimeout(() => { sending = undefined; void send(); }, ms).unref(); }

  /** The oldest first. What was taken is removed; without an answer it stays, and the web app knows a row that it has already. */
  const send = () => inTurn(async () => {
    if (stopped || !settings().isOn) return;
    try {
      for (let files = await names(); files.length && !stopped && settings().isOn; files = await names()) {
        const taken: string[] = [];
        const events: unknown[] = [];
        for (const name of files) {
          const those = await rowsOf(name);
          if (events.length && events.length + those.length > MOST) break;
          events.push(...those);
          taken.push(name);
        }
        if (events.length) await post(events);
        for (const name of taken) await rm(join(waiting, name), { force: true });
      }
      tries = 0;
    } catch (error) {
      log(`reports: not sent, ${error instanceof Error ? error.message : error}`);
      soon(times.again[Math.min(tries++, times.again.length - 1)]!);
    }
  });

  async function names(): Promise<string[]> {
    const all = (await readdir(waiting).catch(() => [])).filter((name) => name.endsWith('.json')).sort();
    for (const name of all.slice(0, -ROOM)) await rm(join(waiting, name), { force: true });
    return all.slice(-ROOM);
  }
  async function rowsOf(name: string): Promise<unknown[]> {
    try { const those: unknown = JSON.parse(await readFile(join(waiting, name), 'utf8')); return Array.isArray(those) ? those : []; } catch { return []; /* torn: nothing can be made of it */ }
  }

  /** The web app answers 200 whatever happens, and through another address. Whoever set it up wrong gets a page of Google in place of its answer. */
  async function post(events: unknown[]): Promise<void> {
    const answer = await ask(address, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ events }), signal: AbortSignal.any([cut.signal, AbortSignal.timeout(times.patience)]) });
    const said = await answer.json().catch(() => null) as { ok?: unknown; error?: unknown } | null;
    if (said?.ok !== true) throw new Error(String(said?.error ?? `answered ${answer.status} without a word of its own`));
  }

  // Left from the last time.
  soon(times.keep);
  return {
    state: settings, tell,
    async agree(isOn) {
      const next = { ...settings(), isOn };
      isRefused = !isOn;
      if (!isOn) {
        rows = [];
        cut.abort();
        cut = new AbortController();
        await inTurn(() => rm(waiting, { recursive: true, force: true, maxRetries: 5 }));
      }
      write(next);
      if (isOn) soon(times.keep);
    },
    failed(what, error) {
      const cause = error instanceof Error ? error.stack ?? error.message : String(error);
      tell([{ kind: 'error', at: new Date().toISOString(), what, cause }]);
    },
    async stop() {
      cut.abort();
      await keep();
      stopped = true;
      clearTimeout(sending);
    },
  };
}
