/**
 * The only door to the files of a project. A place is given as its parts below `asset-board/`; each part must be a plain
 * file name, and links are followed before anything is opened, so nothing outside that folder can be reached.
 */
import { randomBytes } from 'node:crypto';
import { realpath as looked } from 'node:fs';
import { lstat, mkdir, readFile, readdir, realpath as told, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join, sep } from 'node:path';
import { promisify } from 'node:util';
import { isSafeName } from '../core/ids.ts';
import { HOME } from '../shared/types.ts';
import { codeOf, isMissing, Refusal, shut } from './errors.ts';
import { each, patiently, SLOW } from './tasks.ts';

/**
 * Paths in the request texts are those of one machine, and the overview is drawn anew with every export: two people would
 * collide in it each time. Single files are copies that one person took along, and an outlined part is only for the machine that asked for it. The rest
 * is only of use to the one running now.
 */
const GITIGNORE = '/.lock\n/trash/\n/boards/*/inbox/\n/boards/*/requests/*.md\n/boards/*/images/vung-*.png\n/exports/*/tong-quan-*.png\n/png/\n*.tmp\n';
/** As it was before there were single files and outlined parts. One that a person changed since is theirs. */
const BEFORE = GITIGNORE.replace('/boards/*/images/vung-*.png\n', '').replace('/png/\n', '');

/** The list in an export folder, see exports.ts. The only hidden file that has a place here; no address leads to it. */
export const EXPORT_LIST = '.xuat.txt';

export interface Mark { size: number; modified: number }
/** Tells two versions of a file apart. */
export const markText = ({ size, modified }: Mark): string => `${size} ${modified}`;

export interface Entry { name: string; isFolder: boolean }

export interface Disk {
  /** Absolute path of `asset-board/`, which may not exist yet. */
  home: string;
  /** Makes `asset-board/` when it is not there. */
  open(): Promise<void>;
  /** Keeps what belongs to this machine out of Git. */
  ignore(): Promise<void>;
  /** The same for single files and outlined parts, in a project from before there were any. */
  ignoreNew(): Promise<void>;
  /** What is in a folder; nothing when there is no such folder. Names that may not be used and links to elsewhere are left out. */
  list(...parts: string[]): Promise<Entry[]>;
  /**
   * Names in a folder and nothing else about them; none when there is no such folder. `list` asks where each file leads that a cloud drive keeps online, which takes long
   * for a thousand pictures.
   */
  names(...parts: string[]): Promise<string[]>;
  /** The files in a folder whose name is `wanted`. Others are not even looked at. */
  marks(parts: string[], wanted: (name: string) => boolean): Promise<Map<string, Mark>>;
  /** Where a file really is; null when there is none. */
  find(parts: string[]): Promise<{ path: string; mark: Mark } | null>;
  /** Where a folder is that Finder or Explorer may open; null when there is none. Refuses what could be a program. */
  openable(parts: string[]): Promise<string | null>;
  read(parts: string[], limit: number): Promise<Buffer | null>;
  /** All or nothing: whoever reads meanwhile gets the old file or the new one, never a half. Makes the folder when needed. */
  write(parts: string[], data: string | Uint8Array): Promise<void>;
  /** Makes sure a folder is there. */
  folder(parts: string[]): Promise<void>;
  /** Moves a file or folder to `trash/`. What is gone already needs no more deleting. */
  trash(parts: string[]): Promise<void>;
}

/** On some drives of Windows, like those of a cloud other than OneDrive, the system cannot say where a file really is. Then Node looks for links by itself. */
const realpath = (path: string): Promise<string> => told(path).catch((error: unknown) => { if (['UNKNOWN', 'EISDIR'].includes(codeOf(error))) return promisify(looked)(path); throw error; });

/** `wrote` hears of every file this server writes, and with null of everything it moved away. */
export function createDisk(project: string, wrote: (path: string, mark: Mark | null) => void): Disk {
  const home = join(project, HOME);

  /** The real place of something that exists, or null. */
  async function real(path: string): Promise<string | null> {
    try {
      const [root, place] = await Promise.all([realpath(home), realpath(path)]);
      if (place === root || place.startsWith(root + sep)) return place;
    } catch (error) { if (isMissing(error)) return null; throw error; }
    throw new Refusal(403, 'File này nằm ngoài thư mục asset-board của project nên không mở được.');
  }

  /** Makes a folder step by step, so a link on the way is noticed before anything is made behind it. */
  async function make(parts: string[]): Promise<string> {
    const whole = join(home, ...parts);
    if (await real(whole)) return whole;
    let path = home;
    for (const part of parts) {
      path = join(path, part);
      try { await mkdir(path); } catch (error) { if (codeOf(error) !== 'EEXIST') throw error; await real(path); }
    }
    return whole;
  }

  async function put(path: string, data: string | Uint8Array): Promise<Mark> {
    const draft = join(path, '..', `.${randomBytes(6).toString('hex')}.tmp`);
    try {
      // After a power cut Windows may know the new name and have nothing in the file yet. A picture is large, and can be drawn or brought once more.
      await writeFile(draft, data, { flag: 'wx', flush: process.platform === 'win32' && typeof data === 'string' });
      // Before the move: afterwards somebody else may have changed the file already.
      const { size, mtimeMs } = await stat(draft);
      await patiently(() => rename(draft, path), SLOW);
      return { size, modified: mtimeMs };
    } catch (error) { await rm(draft, { force: true }); throw error; }
  }

  async function find(parts: string[]): Promise<{ path: string; mark: Mark } | null> {
    const names = parts.map(checked);
    return patiently(async () => {
      const path = await real(join(home, ...names));
      if (!path) return null;
      const found = await stat(path);
      return found.isFile() ? { path, mark: { size: found.size, modified: found.mtimeMs } } : null;
    });
  }

  async function list(...parts: string[]): Promise<Entry[]> {
    const path = await real(join(home, ...parts.map(checked)));
    if (!path) return [];
    let entries;
    try { entries = (await readdir(path, { withFileTypes: true })).filter(({ name }) => isSafeName(name)); }
    catch (error) { if (isMissing(error)) return []; throw error; }
    const found = await each(entries, async (entry): Promise<Entry | null> => {
      if (entry.isFile() || entry.isDirectory()) return { name: entry.name, isFolder: entry.isDirectory() };
      // Windows can show a file that a cloud drive keeps online as a link: what counts is where it leads.
      const place = await real(join(path, entry.name)).catch(() => null);
      const target = place && await stat(place).catch(() => null);
      return target && (target.isFile() || target.isDirectory()) ? { name: entry.name, isFolder: target.isDirectory() } : null;
    });
    return found.filter((entry) => entry !== null);
  }

  return {
    home, find, list,
    async names(...parts) {
      const path = await real(join(home, ...parts.map(checked)));
      try { return path ? await patiently(() => readdir(path)) : []; } catch (error) { if (isMissing(error)) return []; throw error; }
    },
    async open() {
      try { await mkdir(home); return; } catch (error) { if (process.platform === 'win32' && isMissing(error) && await exists(project)) throw shut(); if (codeOf(error) !== 'EEXIST') throw error; }
      if ((await stat(home)).isDirectory()) return;
      throw new Refusal(409, 'Project đã có một file tên asset-board nên không tạo được thư mục cùng tên. Hãy đổi tên file đó rồi thử lại.');
    },
    async ignore() { const path = join(home, '.gitignore'); if (!(await exists(path))) await put(path, GITIGNORE); },
    async ignoreNew() {
      const path = join(home, '.gitignore');
      // Git on Windows gives every line another end.
      if (await exists(path) && (await readFile(path, 'utf8')).replaceAll('\r\n', '\n') === BEFORE) await put(path, GITIGNORE);
    },
    async openable(parts) {
      const names = parts.map(checked);
      const path = await real(join(home, ...names));
      if (!path || !(await stat(path)).isDirectory()) return null;
      // macOS starts a folder called x.app when it is opened, and a link to one can have any name.
      const links = await each(names.map((_, i) => join(home, ...names.slice(0, i + 1))), async (step) => (await lstat(step)).isSymbolicLink());
      if (!links.includes(true) && ![basename(await realpath(home)), ...names].some((name) => name.includes('.'))) return path;
      throw new Refusal(403, 'Thư mục này là một liên kết hoặc có dấu chấm trong tên nên không mở từ đây được. Hãy mở bằng tay.');
    },
    async marks(parts, wanted) {
      const names = (await list(...parts)).filter((entry) => !entry.isFolder && wanted(entry.name)).map(({ name }) => name);
      const found = await each(names, async (name): Promise<[string, Mark] | null> => {
        try { const { size, mtimeMs } = await patiently(() => stat(join(home, ...parts, name))); return [name, { size, modified: mtimeMs }]; }
        catch (error) { if (isMissing(error)) return null; throw error; }
      });
      return new Map(found.filter((entry) => entry !== null));
    },
    async read(parts, limit) {
      const found = await find(parts);
      if (!found) return null;
      if (found.mark.size > limit) throw new Refusal(413, `File ${parts.at(-1)} lớn hơn ${limit / 1024 / 1024} MB nên không mở được.`);
      return patiently(() => readFile(found.path)).catch((error) => { if (isMissing(error)) return null; throw error; });
    },
    async write(parts, data) {
      const names = parts.map(checked);
      const path = join(await make(names.slice(0, -1)), names.at(-1)!);
      wrote(names.join('/'), await put(path, data));
    },
    async folder(parts) { await make(parts.map(checked)); },
    async trash(parts) {
      const names = parts.map(checked);
      const from = join(home, ...names);
      if (!(await real(join(from, '..'))) || !(await exists(from))) return;
      const bin = await make(['trash']);
      const time = stamp(new Date());
      let to = join(bin, `${time}-${names.at(-1)}`);
      for (let n = 2; await exists(to); n++) to = join(bin, `${time}-${n}-${names.at(-1)}`);
      await patiently(() => rename(from, to), SLOW);
      wrote(names.join('/'), null);
    },
  };
}

function checked(name: string): string {
  if (!isSafeName(name) && name !== EXPORT_LIST) throw new Refusal(400, 'Tên file hoặc thư mục này không dùng được. Hãy đổi tên khác.');
  return name;
}

async function exists(path: string): Promise<boolean> {
  try { await lstat(path); return true; } catch (error) { if (isMissing(error)) return false; throw error; }
}

/** 20261223-170512, the time on the person's clock. */
function stamp(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
}
