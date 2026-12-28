/**
 * Packs Asset Board as an app for Windows on Intel and AMD chips, which Windows 11 on ARM runs as well: node desktop/windows.mjs [--out <folder>]
 * [--app | --quick], see parts.mjs. Works on a Mac only. The installer is made by NSIS: brew install makensis.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { ico } from './ico.mjs';
import { markOf } from './mark.mjs';
import { frame, installer, isBare, isQuick, NAME, out, program, run, version } from './parts.mjs';
import { dress } from './resources.mjs';

/** The languages of what Chromium itself says. Without the English one it does not start in any other. */
const LANGUAGES = ['en-US.pak', 'vi.pak'];
/** What of Electron nobody needs here: it draws in three dimensions and on graphics cards by other ways than this page, or tells its makers of crashes. */
const UNUSED = ['dxcompiler.dll', 'vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'vulkan-1.dll', 'electron_wer.dll', 'resources/default_app.asar', 'version'];
/** px. What Windows shows at the usual enlargements of a screen, from the bar at the bottom to the largest view of Explorer. */
const SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256];
/** px of the 1024. A Mac wants air around the drawing. Beside the icons of Windows it would look small with that. */
const DRAWN = 880;
/** Signs. A path may have 259 for most programs of Windows, and so many of them stand before that of a file: C:\Users\<20 letters>\AppData\Local\Programs\Asset Board.new\ */
const LONGEST = 259 - 70;

if (process.platform !== 'darwin') { console.error('This works on a Mac only.'); process.exit(1); }

const work = mkdtempSync(join(tmpdir(), 'asset-board-app-'));
const app = join(work, NAME);
const icon = join(work, 'icon.ico');

function makeIcon() {
  const drawn = join(work, 'icon.png');
  run('sips', '-c', `${DRAWN}`, `${DRAWN}`, join(import.meta.dirname, 'icon.png'), '--out', drawn);
  const pngs = SIZES.map((size) => { const file = join(work, `${size}.png`); run('sips', '-z', `${size}`, `${size}`, drawn, '--out', file); return readFileSync(file); });
  writeFileSync(icon, ico(pngs));
}

/** The frame of Electron, with the name, the icon and the languages of this app. */
async function dressed() {
  await frame('win32-x64', app);
  const words = { CompanyName: NAME, FileDescription: NAME, InternalName: NAME, LegalCopyright: NAME, OriginalFilename: `${NAME}.exe`, ProductName: NAME };
  writeFileSync(join(app, `${NAME}.exe`), dress(readFileSync(join(app, 'electron.exe')), { ico: readFileSync(icon), version, words }));
  cpSync(join(app, 'LICENSE'), join(app, 'LICENSE.electron.txt'));
  for (const name of ['electron.exe', 'LICENSE', ...UNUSED]) rmSync(join(app, name));
  for (const name of readdirSync(join(app, 'locales'))) if (!LANGUAGES.includes(name)) rmSync(join(app, 'locales', name));
}

/** All that an update or the uninstaller may delete: the files of the program, and then its folders from the inside out. Chromium sometimes leaves a debug.log. */
function list() {
  const all = readdirSync(app, { recursive: true, withFileTypes: true }).map((one) => ({ path: relative(app, join(one.parentPath, one.name)).replaceAll('/', '\\'), isFolder: one.isDirectory() }));
  const long = all.find(({ path }) => path.length > LONGEST);
  if (long) throw new Error(`Too long for Windows: ${long.path}`);
  const [files, folders] = [false, true].map((isFolder) => all.filter((one) => one.isFolder === isFolder).map(({ path }) => path).sort());
  return [...files, 'debug.log', 'uninstall.exe', ...folders.reverse().map((path) => `${path}\\`)].map((line) => `${line}\n`).join('');
}

/** Sentences of NSIS that nobody understands who is no developer, and what stands there instead. */
const CLEARER = { 'Trích xuất: lôi khi ghi vào tập tin ': 'Không ghi được file, có thể vì ổ đĩa đã đầy: ', '"Trích xuất: "': '"Đang chép: "' };
/** NSIS has its Vietnamese with most letters in two pieces, which Windows draws badly. */
function words(nsis) {
  const to = join(work, 'words');
  mkdirSync(to);
  const files = ['Vietnamese.nlf', 'Vietnamese.nsh'].map((name) => ({ name, text: readFileSync(join(nsis, 'Contrib/Language files', name), 'utf8').normalize('NFC') }));
  for (const [theirs, ours] of Object.entries(CLEARER)) {
    const file = files.find(({ text }) => text.includes(theirs));
    if (!file) throw new Error(`This NSIS no longer says: ${theirs}`);
    file.text = file.text.replace(theirs, ours);
  }
  for (const { name, text } of files) writeFileSync(join(to, name), text);
  return to;
}

function setup(draft) {
  const nsis = join(realpathSync(run('which', 'makensis').trim()), '../../share/nsis');
  // It wants two bytes for each letter, and a mark in front that says so.
  writeFileSync(join(work, 'files.txt'), `\uFEFF${list()}`, 'utf16le');
  const values = { VERSION: version, MAKER: NAME, APP: app, LIST: join(work, 'files.txt'), ICON: icon, WORDS: words(nsis), MARK: markOf(join(app, 'resources/app/board')), OUT: draft };
  // Unless a language with UTF-8 is set, this makensis breaks off (std::bad_alloc), whatever the script says.
  const env = { ...process.env, LC_ALL: 'en_US.UTF-8', NSISDIR: nsis };
  execFileSync('makensis', ['-NOCONFIG', '-V2', '-INPUTCHARSET', 'UTF8', ...(isQuick ? ['-XSetCompressor /FINAL zlib'] : ['-WX']), ...Object.entries(values).map(([name, value]) => `-D${name}=${value}`), join(import.meta.dirname, 'setup.nsi')], { stdio: ['ignore', 'inherit', 'inherit'], env });
}

try {
  makeIcon();
  await dressed();
  program(join(app, 'resources'));
  if (isBare) {
    mkdirSync(out, { recursive: true });
    rmSync(join(out, NAME), { recursive: true, force: true });
    cpSync(app, join(out, NAME), { recursive: true });
    console.log(join(out, NAME));
  } else installer('windows.exe', setup);
} finally { rmSync(work, { recursive: true, force: true }); }
