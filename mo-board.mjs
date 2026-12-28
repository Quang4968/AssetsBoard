// Opens Asset Board in the browser, without iVisual: node mo-board.mjs [project folder] [--quiet] [--verbose]
// Without a folder the project is this one, so boards and exports are in ./asset-board/.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname;
const options = process.argv.slice(2);
const folder = resolve(options.find((word) => !word.startsWith('--')) ?? here);
if (!existsSync(folder)) { console.error(`Không thấy thư mục ${folder}`); process.exit(1); }
const project = realpathSync(folder);

/** Opens a folder or an address the way a double click does. The Claude app has addresses of its own. */
function openThing(what) {
  const isAddress = /^(https?|claude):/.test(what);
  const [command, ...args] = process.platform === 'darwin' ? ['open', what]
    : process.platform === 'win32' ? (isAddress ? ['rundll32.exe', 'url.dll,FileProtocolHandler', what] : ['explorer.exe', what])
    : ['xdg-open', what];
  spawn(command, args, { stdio: 'ignore', detached: true }).on('error', (error) => console.error(`Không mở được: ${error.message}`)).unref();
}
const browse = (address) => { if (!options.includes('--quiet')) openThing(address); };

/**
 * What the last start left for the next one: a second double click goes back to the board that is running, and after a new
 * start a page that is still open goes on with the same key. After an update the program that runs is known by its number and makes
 * way. Only this person can read the file.
 */
const note = join(tmpdir(), `asset-board-${createHash('sha256').update(project).digest('hex').slice(0, 16)}.json`);
const last = (() => { try { return JSON.parse(readFileSync(note, 'utf8')); } catch { return null; /* the first start */ } })();
/** A copy without sources brings its build along. */
const hasSources = existsSync(join(here, 'src'));
const stamp = stampOf(join(here, hasSources ? 'src' : 'dist'));
if (last && await isRunning(last)) {
  if (last.stamp !== stamp) await retire(last);
  else {
    browse(last.address);
    console.log('Board này đang chạy rồi, đã mở lại trong trình duyệt.');
    process.exit(0);
  }
}
async function isRunning({ origin, token }) {
  try { return (await fetch(`${origin}/api/project`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(2000) })).ok; } catch { return false; }
}

/** What the program is made of: another one after an update. */
function stampOf(folder) {
  const hash = createHash('sha256');
  for (const name of readdirSync(folder, { recursive: true }).sort()) {
    const path = join(folder, name);
    // Finder leaves a hidden file of its own in every folder it shows.
    if (!basename(name).startsWith('.') && statSync(path).isFile()) hash.update(name).update(readFileSync(path));
  }
  return hash.digest('hex').slice(0, 16);
}
/** The one that runs is another build, so it makes way. It saves first, and a page that is open goes on with the new one. */
async function retire(old) {
  // Without a number it is from before this was possible.
  if (old.pid) {
    console.log('Có bản mới nên đang thay bản cũ.');
    try { process.kill(old.pid); } catch { /* it has just ended by itself */ }
    for (let n = 0; n < 50; n++) { if (!(await isRunning(old))) return; await new Promise((done) => { setTimeout(done, 100); }); }
  }
  console.error('Bản cũ của Asset Board vẫn đang chạy. Hãy đóng cửa sổ dòng lệnh (Terminal) của nó và tab đang mở board, rồi mở lại file này.');
  process.exit(1);
}

// Two starts at the same moment, or a file that something else held, can leave half a build without its package.json. build.mjs would refuse it for ever.
if (hasSources && !existsSync(join(here, 'dist/package.json'))) rmSync(join(here, 'dist'), { recursive: true, force: true, maxRetries: 5 });
// Each time, so that an update is never left out.
if (hasSources) execFileSync(process.execPath, [join(here, 'build.mjs')], { stdio: ['ignore', 'ignore', 'inherit'] });
const { startServer } = await import(pathToFileURL(join(here, 'dist/server/server.js')).href);
const log = options.includes('--verbose') ? (line) => console.log(line) : undefined;
// A page of a program from before that knows nothing of updates: it would go on as it is, so it gets no entry any more.
const token = last?.stamp ? last.token : undefined;
// Here people are used to iVisual: whoever wants ChatGPT to draw chooses it in the box. Its app is there for these two systems only.
const chatgpt = ['darwin', 'win32'].includes(process.platform) ? { openAddress: openThing } : undefined;
/**
 * The folder that the app for Mac has too: whoever was asked there, whether something may be told to the makers of this app, is not asked again, and a key for
 * Gemini or Claude counts in both.
 */
const home = process.platform === 'darwin' ? join(homedir(), 'Library/Application Support') : process.platform === 'win32' ? process.env.APPDATA ?? homedir() : join(homedir(), '.config');
const [reports, writers] = ['reports', 'writers'].map((name) => ({ folder: join(home, 'Asset Board', name) }));
const server = await startServer({ project, token, openFolder: openThing, chatgpt, reports, writers: { ...writers, openAddress: openThing }, log });
const address = server.address();
rmSync(note, { force: true });
writeFileSync(note, JSON.stringify({ origin: server.origin, token: server.token, address, pid: process.pid, stamp }), { mode: 0o600, flag: 'wx' });

console.log(`Asset Board đang chạy cho ${project}
Giữ cửa sổ này mở trong lúc làm; đóng nó là tắt Asset Board.

Muốn xem board trong iVisual: mở tab Browser rồi dán địa chỉ này. Đừng gửi địa chỉ cho người khác.
${address}`);
browse(address);

let ending = false;
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    if (ending) return;
    ending = true;
    void server.stop().then(() => process.exit(0));
  });
}
