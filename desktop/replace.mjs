/**
 * What differs between a Mac and Windows when a new version takes the place of this one. When to look and what to fetch is up to src/server/updates.ts, and what is asked
 * before the app closes to main.mjs.
 *   Windows: its installer does everything, see setup.nsi. It is only started.
 *   Mac: the new app is laid out beside the old one while that still runs. Once it has ended, two folders change their names. Always whole apps, never a file in one:
 *   macOS lets a program change an app of somebody else only like this.
 */
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, constants, mkdir, readdir, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const isMac = process.platform === 'darwin';
const NAME = 'Asset Board';
const IDENTIFIER = 'local.asset-board';
/** Lies beside the app, so on the same disk, where another name is all it takes to put an app somewhere else. */
export const BESIDE = '.Asset Board.update';
/** The list that the installer for Windows puts beside the program, see setup.nsi. */
const FILES = 'asset-board-files.txt';
/** ms for each program of macOS. */
const PATIENCE = 120_000;
/** s. A new program is looked at by macOS before it starts for the first time. */
const FIRST_START = 90;

const BLOCKED = 'Windows hoặc phần mềm diệt virus không cho chạy bộ cài. Bấm Mở trang tải về để tải và cài bằng tay, hoặc nhờ người quản lý máy cho phép Asset Board.';
const NOT_READY = 'Chưa chuẩn bị được bản mới. Thử cài lại; vẫn không được thì tải bộ cài về cài đè lên.';
const NOT_YOURS = 'Tài khoản này không được thay app trong thư mục Applications. Nhờ người quản lý máy cài bản mới, hoặc tải về rồi kéo vào Applications và nhập mật khẩu của người đó.';
/** This is no installed copy, e.g. a folder that somebody has unpacked. */
const BY_HAND = 'Bản này không tự lên bản mới được nữa. Tải bộ cài ở trang tải về rồi cài đè lên, board và ảnh giữ nguyên.';

/** An error whose sentence the person can read, known by its name: this file lies outside of the build and has no Trouble of the server. `cause`: for the log. */
const trouble = (sentence, cause) => Object.assign(new Error(sentence, { cause }), { name: 'Trouble' });

/** A program of the system by its whole path, and never through a shell. */
const run = async (command, ...args) => (await promisify(execFile)(command, args, { timeout: PATIENCE })).stdout.trim();
const property = (app, name) => run('/usr/bin/plutil', '-extract', name, 'raw', join(app, 'Contents/Info.plist'));
const mayWrite = (path) => access(path, constants.W_OK);
const isThere = (path) => access(path).then(() => true, () => false);

/** What runs: the app on a Mac, the folder of the program on Windows. */
const own = () => (isMac ? resolve(dirname(process.execPath), '../..') : dirname(process.execPath));

/**
 * Where the new version goes. `obstacle`: a sentence why it cannot go anywhere, or null. `isMoving`: it goes into the Applications folder and not where this one is.
 * The options are for tests.
 */
export async function where({ app = own(), applications = '/Applications', write = mayWrite, onMac = isMac } = {}) {
  if (!onMac) return { obstacle: await isThere(join(app, FILES)) ? null : BY_HAND, isMoving: false, target: app };
  /** What keeps this person from putting an app there, as a word of the system. */
  const keeps = async (...paths) => { for (const path of paths) try { await write(path); } catch (error) { return error.code ?? 'EACCES'; } return null; };
  // An app with the mark of a browser that the Finder has not moved runs from a place by chance that nobody can write to, and cannot know where it really lies.
  const why = app.includes('/AppTranslocation/') ? 'EROFS' : await keeps(app, dirname(app));
  if (!why) return { obstacle: null, isMoving: false, target: app };
  const target = join(applications, `${NAME}.app`);
  // Neither is a password asked for: a program that was just fetched must not teach people to give it one.
  const no = { obstacle: NOT_YOURS, isMoving: false, target };
  // Read-only is also the dmg itself, when the app was started from there.
  if (why !== 'EROFS' || await keeps(applications)) return no;
  if (!await isThere(target)) return { obstacle: null, isMoving: true, target };
  const isOurs = await property(target, 'CFBundleIdentifier').then((found) => found === IDENTIFIER, () => false);
  return !isOurs || await keeps(target) ? no : { obstacle: null, isMoving: true, target };
}

/**
 * The swap on a Mac, once the app has ended. It only gives other names and deletes nothing. The values come as arguments and are never put into this text: the process to
 * wait for, the app, the folder beside it, the note of updates.ts, how many seconds that may stay, the link that names the process of the app that runs, and what opens the
 * app. The new version takes the note away as soon as it starts; when it does not, the old one comes back. One that is only slow is never pulled away from under itself.
 */
export const SWAP = `pid=$1 app=$2 beside=$3 note=$4 patience=$5 lock=$6; shift 6
runs() { one=$(readlink "$lock") && kill -0 "\${one##*-}" 2>/dev/null; }
n=0; while kill -0 "$pid" 2>/dev/null; do [ "$n" -ge 300 ] && exit 1; sleep 0.2; n=$((n+1)); done
if [ -e "$beside/old.app" ]; then "$@"; exit 1; fi
if [ -e "$app" ]; then mv "$app" "$beside/old.app" || { "$@"; exit 1; }; fi
if ! mv "$beside/new.app" "$app"; then [ -e "$beside/old.app" ] && mv "$beside/old.app" "$app"; "$@"; exit 1; fi
"$@"
n=0; while [ -e "$note" ] && { [ "$n" -lt "$patience" ] || runs; }; do sleep 1; n=$((n+1)); done
[ -e "$note" ] && [ -e "$beside/old.app" ] || exit 0
mv "$app" "$beside/new.app" && mv "$beside/old.app" "$app"; "$@"; exit 1
`;

/** Starts a program that goes on when this one ends. Fails when the system does not let it run. */
async function letGo(command, ...args) {
  // Windows keeps the folder a program works in as it is, and that must not be the one of the app.
  const child = spawn(command, args, { detached: true, stdio: 'ignore', cwd: homedir() });
  await once(child, 'spawn');
  child.unref();
}

async function onWindows({ file }) {
  return { drop: async () => {}, start: () => letGo(file).catch((error) => { throw trouble(BLOCKED, error); }) };
}

const detach = (mount) => run('/usr/bin/hdiutil', 'detach', mount).catch(() => run('/usr/bin/hdiutil', 'detach', '-force', mount));
const attach = (file, mount) => run('/usr/bin/hdiutil', 'attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount, file)
  // macOS 27 still does it, but says that one day it will not.
  .catch((error) => run('/usr/sbin/diskutil', 'image', 'attach', '--readOnly', '--nobrowse', '--mountPoint', mount, file).catch(() => { throw error; }));

async function onMac({ file, version, folder, note, lock = '', patience = FIRST_START, opener = (app) => ['/usr/bin/open', '-n', app], ...place }) {
  const { obstacle, target } = await where(place);
  if (obstacle !== null) throw trouble(obstacle);
  const [beside, mount] = [join(dirname(target), BESIDE), join(folder, 'mount')];
  const drop = () => rm(beside, { recursive: true, force: true, maxRetries: 5 });
  try {
    // An old app that still lay in there would swallow the one that is put beside the new one.
    await drop();
    await mkdir(beside);
    await detach(mount).catch(() => undefined);
    await mkdir(mount, { recursive: true });
    await attach(file, mount);
    const app = join(beside, 'new.app');
    // Without the mark of a browser, if there is any: macOS would ask about the new version as if somebody had just fetched it by hand.
    try { await run('/usr/bin/ditto', '--noqtn', join(mount, `${NAME}.app`), app); } finally { await detach(mount).catch(() => undefined); }
    // Not for trust, that is settled, but against a copy with a hole in it.
    const [identifier, number] = await Promise.all([property(app, 'CFBundleIdentifier'), property(app, 'CFBundleShortVersionString')]);
    if (identifier !== IDENTIFIER || number !== version) throw new Error(`${identifier} ${number} and not ${version}`);
    await run('/usr/bin/codesign', '--verify', '--deep', '--strict', app);
  } catch (error) {
    await drop().catch(() => undefined);
    if (error.code === 'ENOSPC' || /No space left/i.test(error.stderr ?? '')) throw Object.assign(new Error('No space left', { cause: error }), { code: 'ENOSPC' });
    throw trouble(NOT_READY, error);
  }
  return {
    drop: () => drop().catch(() => undefined),
    async start() {
      if ((await readdir(beside)).join() !== 'new.app') throw trouble(NOT_READY, new Error('something else lies beside the app'));
      await letGo('/bin/sh', '-c', SWAP, 'asset-board-swap', String(process.pid), target, beside, note, String(patience), lock, ...opener(target)).catch((error) => { throw trouble(NOT_READY, error); });
    },
  };
}

/** Makes everything ready while the app still runs, and changes nothing about it. `start` cannot be taken back, `drop` throws away what was made ready. */
export const prepare = (what) => (isMac ? onMac(what) : onWindows(what));

/** Once a new version runs well: the old one, which lies beside it until then. */
export async function clear(app = own()) {
  if (isMac) await rm(join(dirname(app), BESIDE), { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
}
