/**
 * The Antigravity CLI keeps every conversation on the disk of the person, with its pictures, among those that they had themselves. So each of ours is noted down until that
 * program has removed it again. Nothing of it is ever touched here.
 */
import { spawn } from 'node:child_process';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { endByForce } from './agyline.ts';
import { envFor, type Agy } from './agyprogram.ts';

export interface Traces {
  /** Before a question is put. `id`: of its conversation. */
  note(id: string): Promise<void>;
  /** All that were noted down here, and what another board has left behind. Only once the program that they were held with has ended: it takes away none that is open. */
  remove(agy: Agy): Promise<void>;
}

/** Whatever has another form is no conversation, and could be an option of the program. */
const ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
/** ms. A conversation as old as that is over, whichever board has had it. */
const HOUR = 3_600_000;
/** ms. What could not be removed by then never will be. */
const WEEK = 168 * HOUR;
/** ms */
const PATIENCE = 60_000;
/** The line that starts a program may only be so long. */
const MOST = 100;

/**
 * Whether it has done so. Another small job of that program starts the helpers that the person has set up for it, for nothing, and leaves them behind, see
 * https://github.com/google-antigravity/antigravity-cli/issues/2404. This one may do that too, so what it leaves is ended.
 */
const clean = ({ program: [command, ...before], isOurs }: Agy, ids: string[]): Promise<boolean> => new Promise((done) => {
  const child = spawn(command, [...before, 'conversations', 'clean', '--yes', ...ids], { stdio: 'ignore', windowsHide: true, detached: process.platform !== 'win32', timeout: PATIENCE, env: envFor(isOurs) });
  child.on('error', () => done(false)).on('exit', (code) => { endByForce(child); done(code === 0); });
});

/** `folder`: one of this program alone. It holds an empty file for each conversation. `rest`: nothing is done before the oldest one is so many ms old. */
export function createTraces(folder: string, rest: number, log: (line: string) => void): Traces {
  const mine = new Set<string>();
  const drop = (ids: string[]) => Promise.all(ids.map((id) => rm(join(folder, id), { force: true })));
  return {
    async note(id) {
      if (!ID.test(id)) return;
      mine.add(id);
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, id), '');
    },
    async remove(agy) {
      const names = (await readdir(folder).catch(() => [])).filter((name) => ID.test(name));
      const ages = await Promise.all(names.map((name) => stat(join(folder, name)).then(({ mtimeMs }) => Date.now() - mtimeMs, () => 0)));
      const ids = names.filter((name, n) => mine.has(name) || ages[n]! > HOUR).slice(0, MOST);
      if (!ids.length || Math.max(...ages) < rest) return;
      const isDone = await clean(agy, ids);
      log(`gemini: ${ids.length} conversation(s) ${isDone ? 'removed' : 'could not be removed'}`);
      await drop(isDone ? ids : names.filter((_, n) => ages[n]! > WEEK));
    },
  };
}
