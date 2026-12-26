/**
 * Packs Asset Board as an app for macOS, for Macs with an Apple chip: node desktop/build.mjs [--out <folder>] [--app]
 * --out: where the installer goes, otherwise release/. --app: only the app itself, no installer; for dev/flow-app.mjs.
 * Works on a Mac only. The frame is Electron: it is fetched once from its releases on GitHub into tmp/ and checked against the number below.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';

const NAME = 'Asset Board';
const IDENTIFIER = 'local.asset-board';
const ELECTRON = { version: '45.8.2', sha256: '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e' };
/** The languages of the system's own windows, like the one to choose a folder. All others would only make it larger. */
const LANGUAGES = ['en', 'vi'];
/** GitHub takes no file of 100 MB or more. */
const MOST = 100 * 1024 * 1024;

const root = join(import.meta.dirname, '..');
const { values: options } = parseArgs({ options: { out: { type: 'string' }, app: { type: 'boolean' } } });
const out = resolve(options.out ?? join(root, 'release'));
if (process.platform !== 'darwin') { console.error('This works on a Mac only.'); process.exit(1); }
const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

async function electron() {
  const file = `electron-v${ELECTRON.version}-darwin-arm64.zip`;
  const path = join(root, 'tmp/electron', file);
  if (!existsSync(path)) {
    mkdirSync(join(path, '..'), { recursive: true });
    console.log(`fetching ${file} (116 MB)`);
    const answer = await fetch(`https://github.com/electron/electron/releases/download/v${ELECTRON.version}/${file}`);
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    await pipeline(Readable.fromWeb(answer.body), createWriteStream(`${path}.part`));
    renameSync(`${path}.part`, path);
  }
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  if (hash.digest('hex') !== ELECTRON.sha256) throw new Error(`${path} is not the file that Electron released. Remove it and start again.`);
  return path;
}

/** Changes a list of properties: a text is set, null takes the entry away. */
function plist(path, entries) {
  for (const [key, value] of Object.entries(entries)) {
    if (value !== null) run('plutil', '-replace', key, '-string', value, path);
    else try { run('plutil', '-remove', key, path); } catch { /* it was not there */ }
  }
}

const work = mkdtempSync(join(tmpdir(), 'asset-board-app-'));
const app = join(work, 'stage', `${NAME}.app`);
const inside = (...parts) => join(app, 'Contents', ...parts);

/** The frame of Electron, with the name, the icon and the languages of this app. */
async function frame() {
  run('ditto', '-x', '-k', await electron(), join(work, 'electron'));
  mkdirSync(join(work, 'stage'));
  renameSync(join(work, 'electron/Electron.app'), app);
  renameSync(inside('MacOS/Electron'), inside('MacOS', NAME));
  plist(inside('Info.plist'), {
    CFBundleName: NAME, CFBundleDisplayName: NAME, CFBundleExecutable: NAME, CFBundleIdentifier: IDENTIFIER, CFBundleShortVersionString: version, CFBundleVersion: version,
    CFBundleIconFile: 'icon.icns', CFBundleDevelopmentRegion: 'vi', LSApplicationCategoryType: 'public.app-category.graphics-design',
    ...Object.fromEntries(['Desktop', 'Documents', 'Downloads'].map((place) => [`NS${place}FolderUsageDescription`, 'Để mở board và lưu ảnh trong thư mục bạn chọn.'])),
    NSRemovableVolumesUsageDescription: 'Để mở board và lưu ảnh trên ổ đĩa bạn chọn.', NSNetworkVolumesUsageDescription: 'Để mở board và lưu ảnh trên ổ đĩa bạn chọn.',
    // Electron asks for all it could ever need. This app needs none of these.
    NSCameraUsageDescription: null, NSMicrophoneUsageDescription: null, NSAudioCaptureUsageDescription: null, NSBluetoothAlwaysUsageDescription: null, NSBluetoothPeripheralUsageDescription: null,
    ElectronAsarIntegrity: null,
  });
  for (const helper of readdirSync(inside('Frameworks')).filter((name) => name.startsWith('Electron Helper'))) {
    const [old, name] = [helper.slice(0, -'.app'.length), helper.slice(0, -'.app'.length).replace('Electron', NAME)];
    const kind = /\((\w+)\)/.exec(name)?.[1].toLowerCase();
    renameSync(inside('Frameworks', helper), inside('Frameworks', `${name}.app`));
    renameSync(inside('Frameworks', `${name}.app/Contents/MacOS`, old), inside('Frameworks', `${name}.app/Contents/MacOS`, name));
    plist(inside('Frameworks', `${name}.app/Contents/Info.plist`), { CFBundleName: name, CFBundleDisplayName: name, CFBundleExecutable: name, CFBundleIdentifier: `${IDENTIFIER}.helper${kind ? `.${kind}` : ''}` });
  }
  for (const folder of [inside('Resources'), inside('Frameworks/Electron Framework.framework/Versions/A/Resources')]) {
    for (const name of readdirSync(folder)) if (name.endsWith('.lproj') && !LANGUAGES.includes(name.slice(0, -'.lproj'.length))) rmSync(join(folder, name), { recursive: true });
  }
  for (const name of ['default_app.asar', 'electron.icns']) rmSync(inside('Resources', name));
  for (const name of ['LICENSE', 'LICENSES.chromium.html']) cpSync(join(work, 'electron', name), inside('Resources', name === 'LICENSE' ? 'LICENSE.electron.txt' : name));
}

/** One picture of 1024 px becomes every size the system wants. */
function icon() {
  const set = join(work, 'icon.iconset');
  mkdirSync(set);
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) run('sips', '-z', `${size * scale}`, `${size * scale}`, join(import.meta.dirname, 'icon.png'), '--out', join(set, `icon_${size}x${size}${scale > 1 ? '@2x' : ''}.png`));
  }
  run('iconutil', '-c', 'icns', set, '-o', inside('Resources/icon.icns'));
}

function program() {
  const to = inside('Resources/app');
  mkdirSync(to);
  run(process.execPath, join(root, 'build.mjs'), '--out', join(to, 'board'));
  for (const name of ['main.mjs', 'menu.mjs', 'settings.mjs']) cpSync(join(import.meta.dirname, name), join(to, name));
  writeFileSync(join(to, 'package.json'), JSON.stringify({ name: 'asset-board', productName: NAME, version, type: 'module', main: 'main.mjs' }, null, 2));
}

function sign() {
  // Nobody vouches for it, but without any signature a Mac with an Apple chip does not start it at all.
  run('codesign', '--force', '--deep', '--sign', '-', app);
  run('codesign', '--verify', '--deep', '--strict', app);
}

function installer() {
  const file = join(out, `${NAME.replace(' ', '-')}-${version}-mac.dmg`);
  symlinkSync('/Applications', join(work, 'stage/Applications'));
  cpSync(join(import.meta.dirname, 'mo-lan-dau.txt'), join(work, 'stage/Mở lần đầu.txt'));
  mkdirSync(out, { recursive: true });
  // The one before stays until this one is whole.
  const draft = join(out, `.${process.pid}.dmg`);
  try {
    run('hdiutil', 'create', '-volname', NAME, '-srcfolder', join(work, 'stage'), '-fs', 'HFS+', '-format', 'ULMO', draft);
    const { size } = statSync(draft);
    if (size >= MOST) throw new Error(`The installer has ${size} bytes, and GitHub does not take a file as large as that.`);
    renameSync(draft, file);
    console.log(`${file}\n${(size / 1024 / 1024).toFixed(1)} MB`);
  } finally { rmSync(draft, { force: true }); }
}

try {
  await frame();
  icon();
  program();
  sign();
  if (options.app) {
    mkdirSync(out, { recursive: true });
    rmSync(join(out, `${NAME}.app`), { recursive: true, force: true });
    run('ditto', app, join(out, `${NAME}.app`));
    console.log(join(out, `${NAME}.app`));
  } else installer();
} finally { rmSync(work, { recursive: true, force: true }); }
