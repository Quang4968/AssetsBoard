/** The Antigravity CLI of Google, called agy: where it is on a machine, and how it gets into a folder of this program when it is not there. */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { chmod, mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { newLetters } from '../core/ids.ts';
import { isProgram, type Program } from './codex.ts';
import { codeOf } from './errors.ts';
import { patiently, SLOW } from './tasks.ts';
import { Trouble } from './trouble.ts';

/** `args`: what makes it answer us. `isOurs`: it lies in a folder of this program. */
export interface Agy { program: Program; args: string[]; version: string; isOurs: boolean }
export interface Programs {
  /** Those that are new enough, the person's own first. `isOld`: there is one, but it is not. */
  find(): Promise<{ all: Agy[]; isOld: boolean }>;
  /** Google takes this version no longer. */
  retire(version: string): void;
  /** Fetches the one that Google has now. `told` hears so many percent. Fails with Trouble. */
  get(told: (percent: number) => void, signal: AbortSignal): Promise<void>;
}
export interface ProgramsOptions {
  /** A folder of this program alone. */
  folder: string;
  /** Default: that of the person. Only then the usual folders for programs count as well. */
  home?: string;
  fetch: typeof fetch;
  /** A stand-in, for tests. */
  program?: Program;
}

/** Before it the page to sign in could stay blank, and an answer could hang for ever. */
const LEAST = '1.6.2';
/** Says where Google has the file for each system. It is read anew each time, as they ask for: https://github.com/google-antigravity/antigravity-cli/issues/1505 */
const REGISTRY = 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json';
const ENTRY = 'antigravity-acp';
/** That list lies with somebody else. The program itself comes from nobody but Google. */
const GOOGLE = /^https:\/\/(?:storage\.googleapis\.com\/antigravity-public|dl\.google\.com)\//;
const SYSTEMS: Record<string, string> = { 'darwin arm64': 'darwin-aarch64', 'darwin x64': 'darwin-x86_64', 'win32 x64': 'windows-x86_64', 'win32 arm64': 'windows-aarch64' };
const PACKED = /\.(?:zip|tgz|tbz2|tar\.\w+)$/i;

/** ms. A virus scanner may read all of a program before that may run for the first time. */
const FIRST = 60_000;
/** ms without a single byte. */
const QUIET = 60_000;
/** Bytes that have to be free. No file of theirs is as large. */
const ROOM = 1_000_000_000;
const HOUR = 3_600_000;

const isWindows = process.platform === 'win32';
/** This one takes a zip as well, on both systems. */
const TAR = isWindows ? join(process.env.SystemRoot ?? 'C:/Windows', 'System32/tar.exe') : '/usr/bin/tar';

/** Runs a program to its end, and gives back what it said. Null when it failed. */
const run = (command: string, args: string[], timeout: number, env = process.env): Promise<string | null> =>
  new Promise((done) => { try { execFile(command, args, { timeout, windowsHide: true, env }, (error, said) => done(error ? null : said)); } catch { done(null); /* some are refused at once */ } });

/**
 * A key that lies around on this machine, or a project of Google Cloud, would pay for what the person takes to go by their plan. And no program brings itself up to date
 * while it runs for us: whatever it has started is ended with it, see agyline.ts, and an update that is cut off could cost the person their own one.
 */
export function envFor(): NodeJS.ProcessEnv {
  const kept = Object.entries(process.env).filter(([name]) => !/^(?:GEMINI_API_KEY|GOOGLE_API_KEY|GOOGLE_GEMINI_BASE_URL|AGY_ADC_AUTH)$/i.test(name));
  return { ...Object.fromEntries(kept), AGY_CLI_DISABLE_AUTO_UPDATE: 'true' };
}

export const isAtLeast = (version: string, least: string): boolean => version.localeCompare(least, 'en', { numeric: true }) >= 0;
const askVersion = ([command, ...before]: Program): Promise<string | null> => run(command, [...before, '--version'], FIRST, envFor());
/** An editor of Google can be started as agy too. It answers with several lines, and would open a window for whatever else it is told. */
export const versionOf = async (program: Program): Promise<string | null> => /^(?:[a-z]+ )*v?(\d+\.\d+\.\d+)\S*$/i.exec((await askVersion(program))?.trim() ?? '')?.[1] ?? null;

/** Folders where the person may have it. With another home than theirs nothing else of this machine counts. */
export function foldersFor(home?: string, platform: string = process.platform, { PATH = '', LOCALAPPDATA }: NodeJS.ProcessEnv = process.env): string[] {
  const [own, path] = home === undefined ? [homedir(), PATH.split(delimiter).filter(Boolean)] : [home, []];
  // An app that was started from the Dock has none of the usual folders in its PATH.
  if (platform !== 'win32') return [...path, join(own, '.local/bin'), ...(home === undefined ? ['/opt/homebrew/bin', '/usr/local/bin'] : [])];
  const local = home === undefined && LOCALAPPDATA ? LOCALAPPDATA : join(own, 'AppData/Local');
  return [...path, join(local, 'agy/bin'), join(local, 'Microsoft/WinGet/Links')];
}

const cutOff = () => new Trouble('Chưa tải được Gemini từ Google. Kiểm tra mạng rồi bấm tải lại.', 'one', 'offline');
const noRoom = () => new Trouble('Ổ đĩa không đủ chỗ để tải Gemini, cần trống khoảng 1 GB. Xoá bớt file trên máy rồi bấm tải lại.', 'one', 'no room');
const spoilt = () => new Trouble('File tải về không đúng bản của Google nên Asset Board đã xoá nó. Bấm tải lại lần nữa.', 'one', 'spoilt');
const moved = () => new Trouble('Google vừa đổi cách phát hành Antigravity CLI nên Asset Board chưa tải được. Dùng khoá Gemini, hoặc đợi bản Asset Board mới.', 'one', 'moved');
/** What the system says of a disk without room. */
export const FULL = ['ENOSPC', 'EDQUOT'];
const LOCKED = ['EACCES', 'EPERM', 'EBUSY', 'EROFS'];

/** What stands in the list for this machine. */
interface Entry { version: string; archive: string; cmd: string; sha256: string; args: string[] }
async function readEntry(call: typeof fetch, signal: AbortSignal): Promise<Entry> {
  const answer = await call(REGISTRY, { signal: AbortSignal.any([signal, AbortSignal.timeout(QUIET)]), redirect: 'error' }).catch(() => null);
  const list: unknown = answer?.ok ? await answer.json().catch(() => null) : null;
  // It may also be the page of a hotel that wants to be read first.
  if (!list) throw cutOff();
  const { agents } = Object(list) as { agents?: { id?: string; version?: string; distribution?: { binary?: Record<string, Partial<Entry>> } }[] };
  const { version = '', distribution } = (Array.isArray(agents) ? agents : []).find((one) => one?.id === ENTRY) ?? {};
  if (!distribution?.binary) throw moved();
  const build = distribution.binary[SYSTEMS[`${process.platform} ${process.arch}`] ?? ''];
  if (!build) throw new Trouble('Google không có Antigravity CLI cho loại máy này. Dùng khoá Gemini để viết.', 'one', 'no file');
  const { cmd = '', sha256 = '', args } = build;
  const archive = URL.parse(String(build.archive))?.href ?? '';
  const isWhole = GOOGLE.test(archive) && /^[\da-f]{64}$/i.test(sha256) && /^\d+\.\d+\.\d+$/.test(version) && /^(?:\.\/)?\w[\w.-]*(?:\/\w[\w.-]*)*$/.test(cmd);
  // Whoever writes that list shall not be able to let it do whatever it likes here. An option with a path could have it write over a file of the person.
  const isHarmless = Array.isArray(args) && args[0] === 'acp'
    && args.slice(1).every((one) => typeof one === 'string' && /^--[\w-]+(?:=[\w-]+)?$/.test(one) && !one.includes('skip-permissions'));
  if (!isWhole || !isHarmless) throw moved();
  return { version, archive, cmd, sha256: sha256.toLowerCase(), args };
}

/** Writes the file, and sees whether it is the one that Google has made. */
async function download(call: typeof fetch, { archive, sha256 }: Entry, to: string, told: (percent: number) => void, signal: AbortSignal): Promise<void> {
  const stop = new AbortController();
  const quiet = setTimeout(() => stop.abort(), QUIET);
  const either = AbortSignal.any([signal, stop.signal]);
  const hash = createHash('sha256');
  try {
    const { ok, body, headers } = await call(archive, { signal: either, redirect: 'error' });
    if (!ok || !body) throw cutOff();
    const all = Number(headers.get('content-length')) || Infinity;
    let have = 0;
    await pipeline(body, async function* (parts: AsyncIterable<Uint8Array>) {
      for await (const part of parts) {
        quiet.refresh();
        hash.update(part);
        have += part.length;
        if (have > ROOM) throw spoilt();
        // The rest is for unpacking it, and for its first start.
        told(Math.min(99, Math.floor((have / all) * 100)));
        yield part;
      }
    }, createWriteStream(to), { signal: either });
  } catch (error) { throw error instanceof Trouble || [...FULL, ...LOCKED].includes(codeOf(error)) ? error : cutOff(); } finally { clearTimeout(quiet); }
  if (hash.digest('hex') !== sha256) throw spoilt();
}

/** ms since anything in a folder was last another. */
async function restsFor(folder: string): Promise<number> {
  const inside = (await readdir(folder).catch(() => [])).map((name) => join(folder, name));
  const times = await Promise.all([folder, ...inside].map((path) => stat(path).then(({ mtimeMs }) => mtimeMs, () => 0)));
  return Date.now() - Math.max(...times);
}

export function createPrograms({ folder, home, fetch: call, program }: ProgramsOptions): Programs {
  /** Names the folder beside it that holds our copy. Any other one is not whole yet, or has had its time. */
  const file = join(folder, 'program.json');
  let retired: string | null = null;
  const isFit = (version: string) => isAtLeast(version, LEAST) && !(retired && isAtLeast(retired, version));

  async function ours(): Promise<Agy & { name: string } | null> {
    try {
      const { version, path, args } = JSON.parse(await readFile(file, 'utf8')) as { version: string; path: string[]; args: string[] };
      const command = join(folder, ...path);
      return await isProgram(command) ? { program: [command], args, version, isOurs: true, name: path[0]! } : null;
    } catch { return null; /* nothing was ever fetched */ }
  }
  /** Another board may be fetching right now: what is still written to is left alone. */
  async function tidy(kept?: string): Promise<void> {
    for (const name of await readdir(folder).catch(() => [])) {
      const path = join(folder, name);
      // Windows removes no program that runs. The next time it does.
      if (name !== kept && path !== file && await restsFor(path) > HOUR) await rm(path, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  return {
    async find() {
      const own = await ours();
      void tidy(own?.name);
      const paths = foldersFor(home).map((one) => join(one, isWindows ? 'agy.exe' : 'agy'));
      const theirs = program ? [program] : (await Promise.all([...new Set(paths)].map(async (path) => (await isProgram(path) ? [[path] as const] : [])))).flat();
      const versions = await Promise.all(theirs.map((one) => versionOf(one)));
      const all = [...theirs.flatMap((one, n): Agy[] => (versions[n] ? [{ program: one, args: ['acp'], version: versions[n], isOurs: false }] : [])), ...(own ? [own] : [])];
      const fit = all.filter(({ version }) => isFit(version));
      return { all: fit, isOld: !fit.length && all.length > 0 };
    },
    retire(version) { retired = version; },
    async get(told, signal) {
      const [before, entry] = await Promise.all([ours(), readEntry(call, signal)]);
      if (!isFit(entry.version)) throw new Trouble('Google chưa có bản Antigravity CLI mới hơn. Dùng khoá Gemini, hoặc vài hôm nữa thử lại.', 'one', 'no newer');
      const name = `${entry.version}-${newLetters(8)}`;
      const into = join(folder, name);
      const drop = () => rm(into, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
      try {
        await mkdir(into, { recursive: true });
        const { bavail, bsize } = await statfs(into).catch(() => ({ bavail: Infinity, bsize: 1 }));
        if (bavail * bsize < ROOM) throw noRoom();
        const isPacked = PACKED.test(new URL(entry.archive).pathname);
        const path = entry.cmd.replace(/^\.\//, '').split('/').slice(isPacked ? 0 : -1);
        const fetched = join(into, isPacked ? 'download' : path[0]!);
        await download(call, entry, fetched, told, signal);
        if (isPacked) {
          if (await run(TAR, ['-xf', fetched, '-C', into], FIRST) === null) throw spoilt();
          await rm(fetched);
        }
        const command = join(into, ...path);
        await chmod(command, 0o755);
        if (await askVersion([command]) === null) throw new Trouble('Đã tải xong nhưng máy này không chạy được Antigravity CLI. Máy của công ty thì có thể đã chặn nó. Dùng khoá Gemini để viết.', 'one', 'does not run');
        const now = await ours();
        // Another board was quicker.
        if (now && now.name !== before?.name && isAtLeast(now.version, entry.version)) { await drop(); return; }
        // Another board may be about to write it as well.
        const draft = join(into, 'program.json');
        await writeFile(draft, JSON.stringify({ version: entry.version, path: [name, ...path], args: entry.args }));
        await patiently(() => rename(draft, file), SLOW);
      } catch (error) {
        await drop();
        if (error instanceof Trouble) throw error;
        throw FULL.includes(codeOf(error)) ? noRoom() : new Trouble('Không ghi được vào thư mục riêng của Asset Board nên chưa tải được Gemini. Khởi động lại máy rồi bấm tải lại.', 'one', codeOf(error) || 'locked');
      }
      await tidy(name);
    },
  };
}
