/**
 * One writer per project. A file in `asset-board/` says who it is; every other server may only look. Nothing is written before
 * the first change: until then a server just watches whether somebody else has taken the lock. A server that nobody looks at
 * any more gives it back, for the person may have gone on in another window.
 */
import { randomBytes } from 'node:crypto';
import { readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { createQueue } from '../core/queue.ts';
import { codeOf, isMissing, Refusal, shut } from './errors.ts';
import { patiently } from './tasks.ts';

/** The file. OneDrive passes over whatever ends like this, and Git as well, see disk.ts. */
export const LOCK = '.dang-mo.tmp';
/** Its name up to 0.3.0. OneDrive takes no file that is called so, and complains about it for ever. */
export const OLD_LOCK = '.lock';

/** `alone`: after so long without a page or a change the lock is given back. */
export interface LockTimes { refresh: number; retry: number; dead: number; alone: number }
const TIMES: LockTimes = { refresh: 15_000, retry: 5_000, dead: 60_000, alone: 60_000 };

/** `server` tells two servers of one process apart. */
interface Note { pid: number; host: string; time: string; server: string }
type Owner = 'nobody' | 'me' | 'other';

export interface Lock {
  /** Looks who has the lock. True unless it is another server. */
  check(): Promise<boolean>;
  /** Takes the lock, or false when another server has it. Asked before every write, for a computer that slept may have lost it. */
  take(): Promise<boolean>;
  /** The sentence for a write that was refused. */
  refusal(): Refusal;
  /** Gives the lock back and stops. */
  release(): Promise<void>;
}

/** `changed` hears when this server may write from now on, or no longer. `visited`: is a page there, or was one until so many ms ago? */
export function createLock(
  home: string, changed: (writer: boolean) => void, log: (line: string) => void, times = TIMES, visited: (ms: number) => boolean = () => true,
): Lock {
  const path = join(home, LOCK);
  const draft = join(home, '.sap-mo.tmp');
  const me = randomBytes(8).toString('hex');
  const turn = createQueue();
  let owner: Owner = 'nobody';
  /** When a change last asked for the lock. */
  let asked = -Infinity;
  let released = false;
  let machine: string | null = null;

  /** A lock is dead when its process is gone from this machine, or when nobody has renewed it for a while. */
  async function ownerOf(path: string): Promise<Owner> {
    let note: Partial<Note>; let time: number;
    try {
      note = read(await patiently(() => readFile(path, 'utf8')));
      time = Date.parse(note.time ?? '') || (await stat(path)).mtimeMs;
    } catch (error) { if (isMissing(error)) return 'nobody'; throw error; }
    if (note.server === me) return 'me';
    if (Date.now() - time > times.dead) return 'nobody';
    const here = note.host === hostname();
    if (here && !isRunning(note.pid)) return 'nobody';
    machine = here ? null : note.host ?? null;
    return 'other';
  }

  async function look(): Promise<Owner> {
    const owner = await ownerOf(path);
    return owner === 'nobody' ? ownerOf(join(home, OLD_LOCK)) : owner;
  }

  /** Writes the lock while it is `mine` to write. Only one server at a time can make the draft, so two never take over the same dead lock. */
  async function put(mine: Owner[]): Promise<boolean> {
    const note: Note = { pid: process.pid, host: hostname(), time: new Date().toISOString(), server: me };
    try { await patiently(() => writeFile(draft, `${JSON.stringify(note)}\n`, { flag: 'wx' })); }
    catch (error) {
      if (isMissing(error)) { if (process.platform === 'win32' && await stat(home).then(() => true, () => false)) throw shut(); return false; }
      if (codeOf(error) !== 'EEXIST') throw error;
      const { mtimeMs } = await stat(draft).catch(() => ({ mtimeMs: Date.now() }));
      if (Date.now() - mtimeMs > times.dead) await rm(draft, { force: true });
      return false;
    }
    try {
      if (mine.includes(await look())) { await patiently(() => rename(draft, path)); return true; }
    } catch (error) { await rm(draft, { force: true }); throw error; }
    await rm(draft, { force: true });
    return false;
  }

  function settle(next: Owner): boolean {
    const before = owner !== 'other'; const now = next !== 'other';
    if (owner !== next) log(`lock: ${{ nobody: 'free', me: 'taken by this server', other: `held by another server${machine ? ` on ${machine}` : ''}` }[next]}`);
    owner = next;
    if (before !== now) changed(now);
    return now;
  }

  const isWanted = () => !released && (visited(times.alone) || performance.now() - asked < times.alone);
  const giveBack = async () => { if (owner === 'me' && await look() === 'me') await rm(path, { force: true }); };

  const take = () => turn(async () => {
    if (released) return false;
    asked = performance.now();
    let seen = await look();
    if (seen === 'nobody') seen = await put(['nobody']) ? 'me' : 'other';
    return settle(seen);
  });
  const check = () => turn(async () => {
    const seen = await look();
    // Whoever was refused waits for the lock and takes it. Whoever never wanted it leaves no trace.
    if (seen === 'nobody' && owner !== 'nobody' && isWanted()) return settle(await put(['nobody']) ? 'me' : owner === 'me' ? 'nobody' : 'other');
    return settle(seen);
  });
  // `nobody`: something like `git clean` took the file away.
  const renew = () => turn(async () => { if (owner === 'me' && !(await put(['me', 'nobody']))) settle(await look()); });
  const rest = () => turn(async () => { if (owner === 'me' && !isWanted()) { await giveBack(); settle('nobody'); } });

  const failed = (error: unknown) => log(`lock: ${codeOf(error) || String(error)}`);
  const timers = [
    setInterval(() => { (owner === 'me' ? rest() : check()).catch(failed); }, times.retry),
    setInterval(() => { renew().catch(failed); }, times.refresh),
  ];
  for (const timer of timers) timer.unref();

  return {
    check, take,
    refusal() {
      const who = machine ? `Máy “${machine}”` : 'Một cửa sổ khác';
      return new Refusal(423, `${who} đang sửa project này nên ở đây chỉ xem được. Muốn sửa ở đây thì đóng Asset Board bên đó rồi chờ khoảng một phút.`);
    },
    async release() {
      for (const timer of timers) clearInterval(timer);
      await turn(async () => { released = true; await giveBack(); owner = 'nobody'; });
    },
  };
}

function read(text: string): Partial<Note> {
  try { return Object(JSON.parse(text)) as Partial<Note>; } catch { return {}; /* half written or not ours: its age decides */ }
}

/** Signal 0 only asks. A number that is no process id is not proof of anything. */
export function isRunning(pid: unknown): boolean {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) return true;
  try { process.kill(pid, 0); return true; } catch (error) { return codeOf(error) !== 'ESRCH'; }
}
