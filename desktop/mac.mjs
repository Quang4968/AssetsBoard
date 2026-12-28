/**
 * Packs Asset Board as an app for macOS, for Macs with an Apple chip: node desktop/mac.mjs [--out <folder>] [--app], see parts.mjs.
 * Works on a Mac only.
 */
import { cpSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { frame, installer, isBare, NAME, out, program, run, version } from './parts.mjs';

const IDENTIFIER = 'local.asset-board';
/** The languages of the system's own windows, like the one to choose a folder. All others would only make it larger. */
const LANGUAGES = ['en', 'vi'];

if (process.platform !== 'darwin') { console.error('This works on a Mac only.'); process.exit(1); }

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

/** The frame of Electron, with the name and the languages of this app. */
async function dressed() {
  await frame('darwin-arm64', join(work, 'electron'));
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

function sign() {
  // Nobody vouches for it, but without any signature a Mac with an Apple chip does not start it at all.
  run('codesign', '--force', '--deep', '--sign', '-', app);
  run('codesign', '--verify', '--deep', '--strict', app);
}

try {
  await dressed();
  icon();
  program(inside('Resources'));
  sign();
  if (isBare) {
    mkdirSync(out, { recursive: true });
    rmSync(join(out, `${NAME}.app`), { recursive: true, force: true });
    run('ditto', app, join(out, `${NAME}.app`));
    console.log(join(out, `${NAME}.app`));
  } else {
    symlinkSync('/Applications', join(work, 'stage/Applications'));
    cpSync(join(import.meta.dirname, 'mo-lan-dau.txt'), join(work, 'stage/Mở lần đầu.txt'));
    installer('mac.dmg', (draft) => run('hdiutil', 'create', '-volname', NAME, '-srcfolder', join(work, 'stage'), '-fs', 'HFS+', '-format', 'ULMO', draft));
  }
} finally { rmSync(work, { recursive: true, force: true }); }
