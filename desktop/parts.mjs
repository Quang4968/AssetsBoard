/** What the app for Mac and the one for Windows are made of: the frame, which is Electron, and the program that runs in it. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';

export const NAME = 'Asset Board';
const root = join(import.meta.dirname, '..');
export const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
/**
 * `out`: where it goes, otherwise release/. `isBare`: only the app itself, no installer; for dev/flow-app.mjs. `isQuick`: the installer for Windows is made in
 * seconds and gets half as large again, to try something with it.
 */
const { values } = parseArgs({ options: { out: { type: 'string' }, app: { type: 'boolean' }, quick: { type: 'boolean' } } });
export const [out, isBare, isQuick] = [resolve(values.out ?? join(root, 'release')), values.app === true, values.quick === true];

/** Its releases are on GitHub. Each is fetched once into tmp/ and checked against the number that Electron tells for it. */
const ELECTRON = '45.8.2';
const FRAMES = {
  'darwin-arm64': '4b70082b29acbb746d1a0d4f20290ca7f988f2c07a29a2082b2b3b88bac79b1e',
  'win32-x64': '995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3',
};
/** GitHub takes no file of 100 MB or more. */
const MOST = 100 * 1024 * 1024;

export const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** Unpacks the frame for this system into a folder. */
export async function frame(system, to) {
  const file = `electron-v${ELECTRON}-${system}.zip`;
  const path = join(root, 'tmp/electron', file);
  if (!existsSync(path)) {
    mkdirSync(join(path, '..'), { recursive: true });
    const answer = await fetch(`https://github.com/electron/electron/releases/download/v${ELECTRON}/${file}`);
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    console.log(`fetching ${file} (${Math.round(answer.headers.get('content-length') / 1024 / 1024)} MB)`);
    await pipeline(Readable.fromWeb(answer.body), createWriteStream(`${path}.part`));
    renameSync(`${path}.part`, path);
  }
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  if (hash.digest('hex') !== FRAMES[system]) throw new Error(`${path} is not the file that Electron released. Remove it and start again.`);
  run('ditto', '-x', '-k', path, to);
}

/** Puts the program into the folder where Electron looks for one. */
export function program(resources) {
  const to = join(resources, 'app');
  mkdirSync(to);
  run(process.execPath, join(root, 'build.mjs'), '--out', join(to, 'board'));
  for (const name of ['main.mjs', 'claude.mjs', 'menu.mjs', 'replace.mjs', 'settings.mjs']) cpSync(join(import.meta.dirname, name), join(to, name));
  writeFileSync(join(to, 'package.json'), JSON.stringify({ name: 'asset-board', productName: NAME, version, type: 'module', main: 'main.mjs' }, null, 2));
}

/** `make` writes an installer to the path it gets. The one before stays until this one is whole. `ending`: what the name of the file ends with. */
export function installer(ending, make) {
  const file = join(out, `${NAME.replace(' ', '-')}-${version}-${ending}`);
  mkdirSync(out, { recursive: true });
  const draft = join(out, `.${process.pid}.${ending.split('.').at(-1)}`);
  try {
    make(draft);
    const { size } = statSync(draft);
    if (size >= MOST && !isQuick) throw new Error(`The installer has ${size} bytes, and GitHub does not take a file as large as that.`);
    renameSync(draft, file);
    console.log(`${file}\n${(size / 1024 / 1024).toFixed(1)} MB`);
  } finally { rmSync(draft, { force: true }); }
}
