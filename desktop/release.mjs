/**
 * Puts out a version so that every Asset Board finds it by itself: node desktop/release.mjs [--publish [--lost-key] | --new-key]. Works on a Mac only.
 * Without an option it looks at everything, writes tmp/release/latest.json, prints what people would get, and changes nothing on GitHub. --publish: the same, and then the
 * release, which everybody can see. --new-key: makes the key that all of this hangs on, once in the life of the app. --lost-key: the key of before is gone for good, so whoever
 * has the app has to install this version by hand, and hears nothing of it in there.
 *
 * latest.json is what src/server/updates.ts asks for. Its signature is all that the apps believe: whoever has the key can run a program on the machine of every artist, so it
 * lies on one Mac and in a password manager, and never in the repository or on GitHub.
 */
import { execFileSync } from 'node:child_process';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { isNewer, MOST, nameOf } from '../src/server/updates.ts';
import { moduleOf, packageOf } from './ivisual.mjs';
import { markOf } from './mark.mjs';

const ROOT = join(import.meta.dirname, '..');
const KEY = join(homedir(), '.config/asset-board/release-key.pem');
const NAME = 'Asset Board';
/** What an installer is made of. One that is older than the last change of these is not of this version. */
const MADE_OF = ['src', 'desktop', 'connector', 'build.mjs', 'package.json'];
/** GitHub takes no file of 100 MB or more into the repository. */
const LARGEST = 100 * 1024 * 1024;
/** The lowest Windows, as process.getSystemVersion() has it. setup.nsi asks for the same one. */
const WINDOWS = '10.0.10240';
/** GitHub hands out the old release for a moment longer. So many looks, and ms between them. */
const [LOOKS, BETWEEN] = [20, 3000];

const hashOf = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const publicOf = (key) => createPublicKey(key).export({ format: 'der', type: 'spki' }).toString('base64');
const large = (size) => `${(size / 1_000_000).toFixed(1)} MB`;

/**
 * The notes for artists in docs/ban-moi.md, the newest first: a part for each version, and of that every line that begins with "- ". Fails when the first part is not
 * about this version, or when the apps would not take them.
 */
export function newsOf(text, version) {
  const parts = text.split(/^## +/m).slice(1).map((part) => { const [title, ...lines] = part.split(/\r?\n/); return { version: title.trim(), lines: lines.filter((line) => line.startsWith('- ')).map((line) => line.slice(2).trim()) }; });
  if (parts[0]?.version !== version) throw new Error(`the first part has to be about ${version}, and it is about ${parts[0]?.version ?? 'nothing'}`);
  const news = parts.slice(0, MOST.versions);
  for (const [n, { version: of, lines }] of news.entries()) {
    if (n && !isNewer(news[n - 1].version, of)) throw new Error(`${of} stands below ${news[n - 1].version}, and the newest has to be the first`);
    if (!lines.length || lines.some((line) => !line)) throw new Error(`${of} has no line, or an empty one`);
    if (lines.length > MOST.lines) throw new Error(`${of} has ${lines.length} lines, and ${MOST.lines} are the most`);
    const long = lines.find((line) => [...line].length > MOST.letters);
    if (long) throw new Error(`${of} has a line of ${[...long].length} letters, and ${MOST.letters} are the most: ${long.slice(0, 60)}…`);
  }
  return news;
}

/** What stands on the page of the release. */
export const pageOf = (version, macOS, lines) => `## Tải về

| Máy | File |
|---|---|
| Windows 10 và 11 loại 64-bit (chip ARM cần Windows 11) | \`${nameOf(version, 'windows')}\` |
| Mac chip Apple (M1 trở lên), macOS ${macOS.replace(/(?:\.0)+$/, '')} trở lên | \`${nameOf(version, 'mac')}\` |

## Cài trên Windows

1. Tải file \`.exe\` rồi bấm đúp. Trình duyệt hỏi có giữ file không thì chọn giữ (Keep).
2. Windows hiện khung xanh **Windows protected your PC**, vì app nội bộ chưa đăng ký với Microsoft. Bấm **More info**, rồi bấm **Run anyway**.
3. Đợi khoảng một phút, Asset Board tự mở, không cần quyền quản trị.

## Cài trên Mac

1. Mở file \`.dmg\`, kéo **Asset Board** vào thư mục Applications, rồi mở nó ở đó.
2. macOS báo không xác minh được app, vì app nội bộ chưa đăng ký với Apple. Bấm **Xong**, mở Cài đặt hệ thống > Quyền riêng tư & Bảo mật, kéo xuống dưới rồi bấm **Vẫn mở**.

Từ bản 0.5.0, Asset Board tự báo khi có bản mới và tự cài sau khi bạn bấm. Đang dùng bản cũ hơn thì cài đè lên, board và ảnh giữ nguyên. Trên Mac nhớ thoát Asset Board trước khi thay.

\`${packageOf(version)}\` chỉ dành cho đội iVisual gắn vào app của họ, họa sĩ không cần tải.

## Có gì mới

${lines.map((line) => `- ${line}`).join('\n')}
`;

/** One of the words that Windows shows for an installer, or null. */
function wordIn(exe, name) {
  const at = exe.indexOf(Buffer.from(`${name}\0`, 'utf16le'));
  return at < 0 ? null : /^\w+\0+([\da-f.]+)\0/.exec(exe.subarray(at, at + 200).toString('utf16le'))?.[1] ?? null;
}
export const versionIn = (exe) => wordIn(exe, 'ProductVersion');

/** The files of two folders that are not the same, by name. */
function apart(one, other) {
  const files = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => !entry.isDirectory()).map((entry) => relative(folder, join(entry.parentPath, entry.name)));
  const [here, there] = [files(one), files(other)];
  return [...new Set([...here, ...there])].filter((name) => !here.includes(name) || !there.includes(name) || !readFileSync(join(one, name)).equals(readFileSync(join(other, name))));
}

/** Makes the key, never over one that is there: with another one nobody could be updated any more. Returns its public half. */
export function newKey(path = KEY) {
  if (existsSync(path)) throw new Error(`There is a key already: ${path}`);
  const { privateKey } = generateKeyPairSync('ed25519');
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' });
  return publicOf(privateKey);
}

/** Looks at everything and tells all that is wrong, not only the first thing. `ready`: what the release is made of, or null. */
async function look({ root, keyFile, run, fetch, isLost }) {
  const problems = [];
  const check = async (what, job) => { try { return await job(); } catch (error) { problems.push(`${what}: ${error.message.trim()}`); return null; } };
  const { version, updates: { address = '', keys = [] } = {} } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const tag = `v${version}`;
  const [dmg, exe, zip] = [nameOf(version, 'mac'), nameOf(version, 'windows'), packageOf(version)].map((name) => join(root, 'release', name));

  await check('the number', () => {
    const { tagName } = JSON.parse(run('gh', 'release', 'view', '--json', 'tagName'));
    if (!isNewer(version, tagName.replace(/^v/, ''))) throw new Error(`${version} in package.json is not above ${tagName}, which is out already`);
    if (run('git', 'tag', '--list', tag).trim() || run('git', 'ls-remote', '--tags', 'origin', `refs/tags/${tag}`).trim()) throw new Error(`the tag ${tag} is there already`);
  });
  await check('the place where the apps look', () => {
    const { visibility } = JSON.parse(run('gh', 'repo', 'view', address.replace(/\/releases$/, ''), '--json', 'visibility'));
    if (visibility !== 'PUBLIC') throw new Error(`${address} is there only for whoever signs in, and no app does. Nobody would hear of this version`);
  });
  await check('what is not committed', () => {
    const changed = run('git', 'status', '--porcelain', '--untracked-files=no').trim();
    if (changed) throw new Error(`\n${changed}`);
  });
  const commit = await check('the commit', () => {
    const head = run('git', 'rev-parse', 'HEAD').trim();
    if (!/^\s*origin\//m.test(run('git', 'branch', '--remotes', '--contains', head))) throw new Error(`${head.slice(0, 7)} is not on GitHub, push it first`);
    return head;
  });
  for (const [what, file, make] of [['the installer for Mac', dmg, 'mac'], ['the installer for Windows', exe, 'windows']]) await check(what, () => {
    if (!existsSync(file)) throw new Error(`${file} is not there, run: npm run ${make}`);
    const { size, mtimeMs } = statSync(file);
    if (size >= LARGEST) throw new Error(`it has ${large(size)}, and GitHub does not take that`);
    if (mtimeMs / 1000 < Number(run('git', 'log', '-1', '--format=%ct', '--', ...MADE_OF))) throw new Error(`it is older than the last change of the program, run: npm run ${make}`);
  });
  if (existsSync(exe)) await check('the installer for Windows', () => { const found = versionIn(readFileSync(exe)); if (found !== version) throw new Error(`it says ${found ?? 'no number'} and not ${version}`); });
  await check('the lowest Windows', () => {
    const [, build] = /\$\{OrIf\} \$1 < (\d+)/.exec(readFileSync(join(root, 'desktop/setup.nsi'), 'utf8')) ?? [];
    if (`10.0.${build}` !== WINDOWS) throw new Error(`setup.nsi asks for ${build}, and release.mjs tells ${WINDOWS}`);
  });

  const work = mkdtempSync(join(tmpdir(), 'asset-board-release-'));
  const [board, mount] = [join(work, 'board'), join(work, 'mount')];
  /** The keys in the dmg, once it could be read. */
  let packed = null;
  let [macOS, readLatest] = [null, null];
  try {
    await check('the build', async () => {
      run(process.execPath, join(root, 'build.mjs'), '--out', board);
      // Just the code that the apps read it with.
      ({ readLatest } = await import(pathToFileURL(join(board, 'server/updates.js')).href));
    });
    await check('the package for iVisual', () => {
      if (!existsSync(zip)) throw new Error(`${zip} is not there, run: npm run ivisual`);
      if (existsSync(board) && !readFileSync(zip).equals(moduleOf(board, root))) throw new Error('it is not made of what lies here, run: npm run ivisual');
    });
    if (existsSync(dmg)) await check('the dmg', async () => {
      mkdirSync(mount);
      run('/usr/bin/hdiutil', 'attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mount, dmg);
      try {
        const app = join(mount, `${NAME}.app`);
        const property = (name) => run('/usr/bin/plutil', '-extract', name, 'raw', join(app, 'Contents/Info.plist')).trim();
        const found = `${property('CFBundleIdentifier')} ${property('CFBundleShortVersionString')}`;
        if (found !== `local.asset-board ${version}`) throw new Error(`in it lies ${found}`);
        await check('the signature in the dmg', () => { run('/usr/bin/codesign', '--verify', '--deep', '--strict', app); });
        macOS = property('LSMinimumSystemVersion');
        const inside = join(app, 'Contents/Resources/app/board');
        packed = JSON.parse(readFileSync(join(inside, 'package.json'), 'utf8')).updates?.keys ?? [];
        const others = existsSync(board) ? apart(inside, board) : [];
        if (others.length) throw new Error(`it is not made of what lies here, run: npm run mac. Not the same: ${others.slice(0, 5).join(', ')}${others.length > 5 ? ` and ${others.length - 5} more` : ''}`);
      } finally { try { run('/usr/bin/hdiutil', 'detach', mount); } catch { run('/usr/bin/hdiutil', 'detach', '-force', mount); } }
    });
    if (existsSync(exe) && existsSync(board)) await check('what is in the installer for Windows', () => {
      if (wordIn(readFileSync(exe), 'Comments') !== markOf(board)) throw new Error('it is not made of what lies here, run: npm run windows');
    });
  } finally { rmSync(work, { recursive: true, force: true }); }

  const news = await check('docs/ban-moi.md', () => newsOf(readFileSync(join(root, 'docs/ban-moi.md'), 'utf8'), version));
  /** The apps that people have believe the key of the release that is out. */
  async function isOutUnder(those) {
    const from = `${address}/latest/download/latest.json`;
    const answer = await fetch(from, { cache: 'no-store' });
    // The very first one that says anything about itself.
    if (answer.status === 404) return;
    if (!answer.ok) throw new Error(`nobody can say whether the apps know it: ${from} answers ${answer.status}`);
    const text = await answer.text();
    try { readLatest(text, those); } catch (error) {
      throw new Error(`the release that is out is not signed with it (${error.message}). The apps that people have would not believe this one, and all of them would have to install by hand. `
        + 'Put the old key back into the file, beside the new one. Only when it is lost for good: npm run release -- --publish --lost-key');
    }
  }
  // While a key is replaced the file holds the old one and the new one, and both sign: those who only know the old one shall hear of it too.
  const own = await check('the key', async () => {
    if (!existsSync(keyFile)) throw new Error(`${keyFile} is not there. Whoever has the copy puts it back. Only for the very first release: npm run release -- --new-key`);
    if (statSync(keyFile).mode & 0o077) throw new Error(`others can read it, run: chmod 600 ${keyFile}`);
    const all = (readFileSync(keyFile, 'utf8').match(/-----BEGIN PRIVATE KEY-----[^]*?-----END PRIVATE KEY-----/g) ?? []).map((pem) => createPrivateKey(pem));
    const isKnownTo = (those) => all.some((key) => those.includes(publicOf(key)));
    if (!isKnownTo(keys)) throw new Error('its public half is not in package.json (updates.keys)');
    if (packed && !isKnownTo(packed)) throw new Error('its public half is not in the dmg: nobody could be updated from this version on');
    if (!isLost && readLatest) await isOutUnder(all.map(publicOf));
    return all;
  });

  if (problems.length) return { problems, ready: null };
  const file = (path) => ({ size: statSync(path).size, sha256: hashOf(path) });
  const [mac, windows] = [file(dmg), file(exe)];
  const signed = JSON.stringify({ app: 'asset-board', format: 1, version, files: { mac: { ...mac, least: macOS }, windows: { ...windows, least: WINDOWS } }, news });
  const text = JSON.stringify({ signed, signatures: own.map((key) => sign(null, Buffer.from(signed), key).toString('base64')) });
  const latest = await check('latest.json', () => readLatest(text, packed));
  if (!latest) return { problems, ready: null };
  const folder = join(root, 'tmp/release');
  mkdirSync(folder, { recursive: true });
  const [json, page] = [join(folder, 'latest.json'), join(folder, 'trang.md')];
  writeFileSync(json, text);
  writeFileSync(page, pageOf(version, macOS, news[0].lines));
  return { problems, ready: { version, tag, commit, address, latest, page, files: [{ path: dmg, ...mac }, { path: exe, ...windows }, { path: zip, ...file(zip) }, { path: json, ...file(json) }], read: (said) => readLatest(said, packed) } };
}

/** The draft first, and only when all of it lies there just as it was signed everybody can see it, all at once. */
async function publish({ version, tag, commit, address, page, files, read }, { run, say, fetch, between }) {
  run('gh', 'release', 'create', tag, '--draft', '--target', commit, '--title', `${NAME} ${version}`, '--notes-file', page, ...files.map(({ path }) => path));
  const { assets } = JSON.parse(run('gh', 'release', 'view', tag, '--json', 'assets'));
  for (const { path, size, sha256 } of files) {
    const there = assets.find(({ name }) => name === basename(path));
    if (there?.size !== size || there.digest !== `sha256:${sha256}`) throw new Error(`${basename(path)} did not get to GitHub as it was signed. The draft ${tag} stays a draft: remove it there and start again.`);
  }
  run('gh', 'release', 'edit', tag, '--draft=false', '--latest');
  say(`${tag} is out: ${address}/tag/${tag}`);
  for (let n = 1; ; n++) {
    let why;
    try {
      const answer = await fetch(`${address}/latest/download/latest.json`, { cache: 'no-store' });
      const found = answer.ok ? read(await answer.text()).version : `status ${answer.status}`;
      if (found === version) break;
      why = found;
    } catch (error) { why = error.message; }
    if (n === LOOKS) throw new Error(`The release is out, but the apps do not find ${version} at ${address}/latest/download/latest.json: ${why}. Look at it now.`);
    await sleep(between);
  }
  say(`The apps find ${version}.`);
}

/** `run`: starts a program in the folder of the repository and gives back what it said. `isLost`: see --lost-key above. All options but these two are stand-ins for tests. Returns whether all went well. */
export async function release({ isPublic = false, isLost = false, root = ROOT, keyFile = KEY, say = console.log, fetch = globalThis.fetch, between = BETWEEN,
  run = (command, ...args) => execFileSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }) } = {}) {
  const { problems, ready } = await look({ root, keyFile, run, fetch, isLost });
  if (!ready) { say(`Not ready:\n${problems.map((one) => `✗ ${one}`).join('\n')}`); return false; }
  const { version, commit, latest: { files, news }, page } = ready;
  say(`${NAME} ${version}, commit ${commit.slice(0, 7)}\n${Object.entries(files).map(([system, { size, sha256, least }]) => `${system}: ${large(size)}, from ${least}, ${sha256}`).join('\n')}`);
  say(`\nWhat the apps say, the newest first:\n${news.map((one) => `${one.version}\n${one.lines.map((line) => `  - ${line}`).join('\n')}`).join('\n')}`);
  say(`\nThe page of the release:\n\n${readFileSync(page, 'utf8')}`);
  if (!isPublic) { say(`All is well. Nothing on GitHub has changed. To put it out for everybody: npm run release -- --publish`); return true; }
  try { await publish(ready, { run, say, fetch, between }); } catch (error) { say(`✗ ${error.message}`); return false; }
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  const [option, ...more] = process.argv.slice(2);
  const isLost = option === '--publish' && more.join() === '--lost-key';
  if ((more.length && !isLost) || ![undefined, '--publish', '--new-key'].includes(option)) { console.error('usage: node desktop/release.mjs [--publish [--lost-key] | --new-key]'); process.exit(2); }
  if (process.platform !== 'darwin') { console.error('This works on a Mac only.'); process.exit(1); }
  if (option === '--new-key') {
    try {
      const key = newKey();
      console.log(`The key lies in ${KEY}\nKeep a copy of this file in a password manager. Without it nobody who has 0.5.0 can be updated from inside the app.\n\nPut its public half into package.json, updates.keys:\n${key}`);
    } catch (error) { console.error(error.message); process.exit(1); }
  } else process.exit(await release({ isPublic: option === '--publish', isLost }) ? 0 : 1);
}
