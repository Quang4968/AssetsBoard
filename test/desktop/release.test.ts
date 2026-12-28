/** Putting out a version: all that has to be right before, what the apps are told, and that nothing on GitHub changes until somebody asks for it. No real key, git or gh is touched. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, suite, test, type TestContext } from 'node:test';
import { entryOf } from '../../dev/fake-updates.mjs';
import { moduleOf, packageOf } from '../../desktop/ivisual.mjs';
import { markOf } from '../../desktop/mark.mjs';
import { newKey, newsOf, pageOf, release, versionIn, type Releasing } from '../../desktop/release.mjs';
import { createUpdates, MOST, readLatest } from '../../src/server/updates.ts';
import { later, tempFolder, until } from '../server/help.ts';

const REPOSITORY = join(import.meta.dirname, '../..');
const NOT_HERE = process.platform === 'win32' && 'it works on a Mac only';
const VERSION = '0.6.0';
const ADDRESS = 'https://github.example.test/releases';
const COMMIT = 'c0ffee0123456789c0ffee0123456789c0ffee01';
/** s, when the program was changed for the last time. */
const CHANGED = 1_700_000_000;
const NOTES = `# Có gì mới\n\nLời dặn.\n\n## ${VERSION}\n\n- Tìm món theo màu.\n- Mở board nhanh hơn.\n\nKhông phải dòng.\n\n## 0.5.0\n\n- App tự báo khi có bản mới.\n`;

/** The build, once for all of them. */
const built = mkdtempSync(join(tmpdir(), 'asset-board-build-'));
after(() => rmSync(built, { recursive: true, force: true, maxRetries: 5 }));
execFileSync(process.execPath, [join(REPOSITORY, 'build.mjs'), '--out', built]);

const words = (text: string) => Buffer.from(text, 'utf16le');
/** As much of an installer for Windows as anybody looks at. */
const exeOf = (version: string, mark = '') => Buffer.concat([Buffer.from('MZ odd'), words('Comments\0'), words(`${mark}\0`), words('ProductVersion\0'), Buffer.alloc(2), words(`${version}\0`), Buffer.alloc(40)]);

interface Asset { name: string; size: number; digest: string }
/** A repository that is ready to go out, with stand-ins for all that is run. */
function stage(t: TestContext) {
  const root = tempFolder(t);
  const keyFile = join(root, 'home/.config/key.pem');
  const key = newKey(keyFile);
  const file = (path: string, data: string | Buffer) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), data); };
  const buildTo = (folder: string, keys: string[]) => {
    cpSync(built, folder, { recursive: true });
    writeFileSync(join(folder, 'package.json'), JSON.stringify({ name: 'asset-board', version: VERSION, type: 'module', updates: { address: ADDRESS, keys } }));
  };
  /** Packs the one for Windows out of a program with these keys. */
  const pack = (keys: string[]): Buffer => { const folder = tempFolder(t); buildTo(folder, keys); const made = exeOf(VERSION, markOf(folder)); file(exe, made); return made; };
  const [dmg, exe, zip] = [`release/Asset-Board-${VERSION}-mac.dmg`, `release/Asset-Board-${VERSION}-windows.exe`, `release/${packageOf(VERSION)}`];
  /** The package for iVisual holds the keys too, and is made anew with them. */
  const about = (keys: string[], version = VERSION) => { file('package.json', JSON.stringify({ version, updates: { address: ADDRESS, keys } })); buildTo(join(root, 'module'), keys); file(zip, moduleOf(join(root, 'module'), root)); };
  for (const name of ['tich-hop', 'nho-ai-viet', 'gui-ve-drive']) file(`docs/${name}.md`, `# ${name}\n`);
  about([key]);
  file('desktop/setup.nsi', readFileSync(join(REPOSITORY, 'desktop/setup.nsi')));
  file('docs/ban-moi.md', NOTES);
  file(dmg, 'a dmg');
  const good = pack([key]);
  /** What the stand-ins say. */
  const it = {
    out: 'v0.5.0', visibility: 'PUBLIC', tag: '', tagThere: '', changed: '', branches: '  origin/HEAD -> origin/dev\n  origin/dev\n', plist: { CFBundleIdentifier: 'local.asset-board', CFBundleShortVersionString: VERSION, LSMinimumSystemVersion: '13.0' } as Record<string, string>,
    isSigned: true, inDmg: [key], other: '', assets: null as Asset[] | null, created: () => {},
  };
  const calls: string[][] = [];
  const run = (command: string, ...args: string[]): string => {
    calls.push([command, ...args]);
    const [first, second] = args;
    if (command === 'git') {
      if (first === 'tag') return it.tag;
      if (first === 'ls-remote') return it.tagThere;
      if (first === 'status') return it.changed;
      if (first === 'rev-parse') return `${COMMIT}\n`;
      if (first === 'branch') return it.branches;
      if (first === 'log') return `${CHANGED}\n`;
    }
    if (command === 'gh') {
      if (first === 'repo') { assert.equal(args[2], ADDRESS.replace('/releases', '')); return JSON.stringify({ visibility: it.visibility }); }
      if (second === 'view' && args.includes('tagName')) return JSON.stringify({ tagName: it.out });
      if (second === 'create') { const files = args.slice(args.indexOf('--notes-file') + 2); it.assets ??= files.map((path) => { const { size, sha256 } = entryOf(path); return { name: path.split('/').at(-1)!, size, digest: `sha256:${sha256}` }; }); it.created(); return ''; }
      if (second === 'view') return JSON.stringify({ assets: it.assets });
      if (second === 'edit') return '';
    }
    if (command === process.execPath) { buildTo(args[2]!, JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).updates.keys); return ''; }
    if (command.endsWith('/hdiutil')) {
      if (first === 'detach') return '';
      const inside = join(args[args.indexOf('-mountpoint') + 1]!, 'Asset Board.app/Contents/Resources/app/board');
      buildTo(inside, it.inDmg);
      if (it.other) writeFileSync(join(inside, 'core/ids.js'), it.other);
      return '';
    }
    if (command.endsWith('/plutil')) return `${it.plist[args[1]!]}\n`;
    if (command.endsWith('/codesign')) { if (!it.isSigned) throw new Error('a sealed resource is missing or invalid'); return ''; }
    throw new Error(`nobody expects ${command} ${args.join(' ')}`);
  };
  const said: string[] = [];
  const go = (more: Releasing = {}) => { said.length = 0; calls.length = 0; return release({ root, keyFile, run, say: (line) => { said.push(line); }, fetch: async () => new Response('', { status: 404 }), between: 1, ...more }); };
  return { root, keyFile, key, file, about, pack, good, dmg, exe, zip, it, calls, go, said: () => said.join('\n'), latest: () => readFileSync(join(root, 'tmp/release/latest.json'), 'utf8') };
}
/** What of GitHub anybody may ask for without changing it. */
const LOOKS = /^(?:gh (?:release|repo) view|git (?:tag --list|ls-remote|status|rev-parse|branch --remotes|log)) /;
const outside = (calls: string[][]) => calls.filter(([command]) => command === 'gh' || command === 'git').map((call) => call.join(' '));

suite('release', { skip: NOT_HERE }, () => {
  test('all is well: latest.json is what the apps read, and nothing on GitHub was changed', async (t) => {
    const { go, latest, key, root, dmg, exe, calls, said } = stage(t);
    assert.equal(await go(), true, said());
    const { version, files, news, format } = readLatest(latest(), [key]);
    assert.deepEqual([version, format, news.map((one) => [one.version, one.lines])], [VERSION, 1, [[VERSION, ['Tìm món theo màu.', 'Mở board nhanh hơn.']], ['0.5.0', ['App tự báo khi có bản mới.']]]]);
    assert.deepEqual(files, { mac: entryOf(join(root, dmg), '13.0'), windows: entryOf(join(root, exe), '10.0.10240') });
    for (const call of outside(calls)) assert.match(call, LOOKS);
    for (const words of [files!.mac.sha256, files!.windows.sha256, 'macOS 13 trở lên', '- Tìm món theo màu.', 'npm run release -- --publish']) assert.ok(said().includes(words), words);
    // And an app of the version before finds just this.
    const app = createUpdates({ version: '0.5.0', system: 'mac', systemVersion: '13.0', address: ADDRESS, keys: [key], folder: join(root, 'updates'), fetch: async () => new Response(latest()), openAddress() {}, where: async () => ({ obstacle: null, isMoving: false }), install: async () => true, log() {}, failed: assert.fail });
    later(t, app.stop);
    app.step('look');
    await until(() => app.state().state === 'there');
    assert.deepEqual([app.state().next!.version, app.state().next!.news.length], [VERSION, 1]);
  });

  test('each thing that is wrong is told by itself, and then there is no latest.json', async (t) => {
    const wrong: [what: string, change: (one: ReturnType<typeof stage>) => void, says: RegExp][] = [
      ['a number that is out', ({ it }) => { it.out = `v${VERSION}`; }, /the number: 0\.6\.0 in package\.json is not above v0\.6\.0/],
      ['a lower number', ({ it }) => { it.out = 'v0.10.0'; }, /the number: .* not above v0\.10\.0/],
      ['a tag that is there', ({ it }) => { it.tag = `v${VERSION}\n`; }, /the number: the tag v0\.6\.0 is there already/],
      ['a tag on GitHub', ({ it }) => { it.tagThere = `${COMMIT}\trefs/tags/v${VERSION}\n`; }, /the number: the tag/],
      ['a repository that only some can see', ({ it }) => { it.visibility = 'PRIVATE'; }, /the place where the apps look: .* only for whoever signs in/],
      ['something not committed', ({ it }) => { it.changed = ' M src/core/ids.ts\n'; }, /what is not committed: \n?M src\/core\/ids\.ts/],
      ['a commit that nobody has', ({ it }) => { it.branches = ''; }, /the commit: c0ffee0 is not on GitHub/],
      ['no dmg', ({ root, dmg }) => rmSync(join(root, dmg)), /the installer for Mac: .* is not there, run: npm run mac/],
      ['no exe', ({ root, exe }) => rmSync(join(root, exe)), /the installer for Windows: .* is not there, run: npm run windows/],
      ['no package for iVisual', ({ root, zip }) => rmSync(join(root, zip)), /the package for iVisual: .* is not there, run: npm run ivisual/],
      ['a package for iVisual made of something else', ({ file }) => file('docs/tich-hop.md', '# Gắn\n'), /the package for iVisual: it is not made of what lies here, run: npm run ivisual/],
      ['a dmg of yesterday', ({ root, dmg }) => utimesSync(join(root, dmg), CHANGED - 60, CHANGED - 60), /the installer for Mac: it is older than the last change/],
      ['an exe that is too large', ({ file, exe, good }) => file(exe, Buffer.concat([good, Buffer.alloc(100 * 1024 * 1024)])), /the installer for Windows: it has 104\.9 MB/],
      ['an exe of another version', ({ file, exe, good }) => file(exe, Buffer.concat([exeOf('0.5.0', /^Comments\0([\da-f]+)/.exec(good.subarray(6).toString('utf16le'))![1])])), /the installer for Windows: it says 0\.5\.0 and not 0\.6\.0/],
      ['an exe of the same number made of something else', ({ pack }) => { pack([]); }, /what is in the installer for Windows: it is not made of what lies here, run: npm run windows/],
      ['another lowest Windows', ({ file, root }) => file('desktop/setup.nsi', readFileSync(join(root, 'desktop/setup.nsi'), 'utf8').replace('< 10240', '< 19041')), /the lowest Windows: setup\.nsi asks for 19041/],
      ['a dmg of another version', ({ it }) => { it.plist.CFBundleShortVersionString = '0.5.0'; }, /the dmg: in it lies local\.asset-board 0\.5\.0/],
      ['another app', ({ it }) => { it.plist.CFBundleIdentifier = 'com.example.other'; }, /the dmg: in it lies com\.example\.other/],
      ['a broken signature', ({ it }) => { it.isSigned = false; }, /the signature in the dmg: a sealed resource/],
      ['a dmg made of something else', ({ it }) => { it.other = '// yesterday'; }, /the dmg: it is not made of what lies here, run: npm run mac\. Not the same: core[\\/]ids\.js$/m],
      ['no notes', ({ file }) => file('docs/ban-moi.md', NOTES.replace(`## ${VERSION}`, '## 0.5.9')), /docs\/ban-moi\.md: the first part has to be about 0\.6\.0, and it is about 0\.5\.9/],
      ['no key', ({ keyFile }) => rmSync(keyFile), /the key: .* is not there\. Whoever has the copy puts it back/],
      ['a key that others can read', ({ keyFile }) => chmodSync(keyFile, 0o644), /the key: others can read it, run: chmod 600/],
    ];
    for (const [what, change, says] of wrong) {
      const one = stage(t);
      change(one);
      assert.equal(await one.go({ isPublic: true }), false, what);
      assert.match(one.said(), says, what);
      assert.equal(one.said().match(/✗/g)!.length, 1, `${what}: ${one.said()}`);
      assert.equal(existsSync(join(one.root, 'tmp/release/latest.json')), false, what);
      for (const call of outside(one.calls)) assert.match(call, LOOKS, what);
    }
  });

  test('a key that the apps do not know keeps it back, and all that is wrong is told at once', async (t) => {
    const { go, it, about, pack, said, keyFile, key, file, root } = stage(t);
    const strange = newKey(join(root, 'other.pem'));
    about([]);
    pack([]);
    it.inDmg = [];
    assert.equal(await go(), false);
    assert.match(said(), /the key: its public half is not in package\.json/);
    about([key]);
    pack([key]);
    assert.equal(await go(), false);
    assert.match(said(), /the key: its public half is not in the dmg: nobody could be updated from this version on/);
    it.out = 'v1.0.0';
    file('docs/ban-moi.md', 'x');
    assert.equal(await go(), false);
    assert.deepEqual(said().match(/^✗ [^:]+/gm), ['✗ the number', '✗ the dmg', '✗ docs/ban-moi.md', '✗ the key']);
    // While a key is replaced both lie in the file, and both sign.
    it.out = 'v0.5.0';
    file('docs/ban-moi.md', NOTES);
    writeFileSync(keyFile, readFileSync(keyFile, 'utf8') + readFileSync(join(root, 'other.pem'), 'utf8'));
    about([strange]);
    pack([strange]);
    it.inDmg = [strange];
    assert.equal(await go(), true, said());
    const text = readFileSync(join(root, 'tmp/release/latest.json'), 'utf8');
    for (const known of [key, strange]) assert.equal(readLatest(text, [known]).version, VERSION);
  });

  test('it goes out as a draft, is looked at there, and only then is there for everybody', async (t) => {
    const { go, calls, said, latest, root, dmg, exe, zip } = stage(t);
    const asked: string[] = [];
    // GitHub hands out the old one for a moment longer.
    const fetch = async (address: unknown) => { asked.push(String(address)); return asked.length < 4 ? new Response('', { status: 404 }) : new Response(latest()); };
    assert.equal(await go({ isPublic: true, fetch }), true, said());
    const [create, view, edit, ...more] = outside(calls).filter((call) => /^gh/.test(call) && !/^gh (?:repo view|release view --json tagName)/.test(call));
    assert.equal(create, `gh release create v${VERSION} --draft --target ${COMMIT} --title Asset Board ${VERSION} --notes-file ${join(root, 'tmp/release/trang.md')} ${join(root, dmg)} ${join(root, exe)} ${join(root, zip)} ${join(root, 'tmp/release/latest.json')}`);
    assert.deepEqual([view, edit, more], [`gh release view v${VERSION} --json assets`, `gh release edit v${VERSION} --draft=false --latest`, []]);
    assert.deepEqual([asked.length, new Set(asked)], [4, new Set([`${ADDRESS}/latest/download/latest.json`])]);
    assert.match(said(), /The apps find 0\.6\.0\.$/);
  });

  test('a key that the release of before was not signed with does not go out unless somebody says that the old one is lost', async (t) => {
    const { go, about, pack, said, keyFile, key, it, calls, root } = stage(t);
    // What the apps out there believe.
    assert.equal(await go(), true, said());
    const text = readFileSync(join(root, 'tmp/release/latest.json'), 'utf8');
    const fetch = async () => new Response(text);
    assert.equal(await go({ fetch }), true, 'the same key');
    const old = readFileSync(keyFile, 'utf8');
    rmSync(keyFile);
    const next = newKey(keyFile);
    // With and without the old one in the app: what counts is who can sign.
    for (const keys of [[next], [key, next]]) {
      about(keys);
      pack(keys);
      it.inDmg = keys;
      assert.equal(await go({ isPublic: true, fetch }), false);
      assert.match(said(), /✗ the key: the release that is out is not signed with it/);
      assert.ok(!outside(calls).some((call) => /^gh release (?:create|edit)/.test(call)));
    }
    assert.equal(await go({ fetch, isLost: true }), true, said());
    assert.equal(await go({ fetch: async () => new Response('', { status: 503 }) }), false, 'nobody knows');
    // The way it is meant: the new one beside the old one.
    writeFileSync(keyFile, old + readFileSync(keyFile, 'utf8'));
    assert.equal(await go({ fetch }), true, said());
  });

  test('a file that is another one on GitHub keeps the draft a draft', async (t) => {
    const { go, calls, said, it, root, dmg, exe, zip } = stage(t);
    await go();
    const good = [dmg, exe, zip, 'tmp/release/latest.json'].map((path) => { const { size, sha256 } = entryOf(join(root, path)); return { name: path.split('/').at(-1)!, size, digest: `sha256:${sha256}` }; });
    for (const assets of [good.slice(1), good.map((one, n) => (n ? one : { ...one, size: 1 })), good.map((one, n) => (n ? one : { ...one, digest: 'sha256:0' }))]) {
      it.assets = assets;
      assert.equal(await go({ isPublic: true }), false);
      assert.match(said(), /mac\.dmg did not get to GitHub as it was signed\. The draft v0\.6\.0 stays a draft/);
      assert.ok(!outside(calls).some((call) => call.startsWith('gh release edit')));
    }
  });

  test('an installer that is made anew while it goes out is not the one that was signed, and stays a draft', async (t) => {
    const { go, calls, said, it, file, dmg, root } = stage(t);
    // GitHub has just what lies here by then, and every app would throw it away as spoilt.
    const swap = () => { file(dmg, Buffer.from('another dmg')); const { size, sha256 } = entryOf(join(root, dmg)); it.assets!.find(({ name }) => name.endsWith('.dmg'))!.size = size; it.assets!.find(({ name }) => name.endsWith('.dmg'))!.digest = `sha256:${sha256}`; };
    it.created = swap;
    assert.equal(await go({ isPublic: true }), false);
    assert.match(said(), /mac\.dmg did not get to GitHub as it was signed\. The draft v0\.6\.0 stays a draft/);
    assert.ok(!outside(calls).some((call) => call.startsWith('gh release edit')));
  });

  test('a release that the apps do not find is told, for by then everybody can see it', async (t) => {
    const { go, said } = stage(t);
    let count = 0;
    assert.equal(await go({ isPublic: true, fetch: async () => (count++ ? new Response('<!DOCTYPE html>') : new Response('', { status: 404 })) }), false);
    assert.match(said(), /The release is out, but the apps do not find 0\.6\.0/);
  });

  test('the key is made once, for this person alone, and never over one that is there', (t) => {
    const path = join(tempFolder(t), 'deep/er/key.pem');
    const key = newKey(path);
    assert.deepEqual([statSync(path).mode & 0o777, Buffer.from(key, 'base64').length], [0o600, 44]);
    const before = readFileSync(path, 'utf8');
    assert.throws(() => newKey(path), /There is a key already/);
    assert.equal(readFileSync(path, 'utf8'), before);
    assert.ok(!before.includes(key));
  });
});

test('the notes: only lines with a dash, for the version that goes out, the newest first, and never more than the apps take', () => {
  const part = (version: string, ...lines: string[]) => `## ${version}\n\n${lines.map((line) => `- ${line}`).join('\n')}\n`;
  assert.deepEqual(newsOf(NOTES, VERSION).map(({ version, lines }) => [version, lines.length]), [[VERSION, 2], ['0.5.0', 1]]);
  assert.deepEqual(newsOf(NOTES.replaceAll('\n', '\r\n'), VERSION), newsOf(NOTES, VERSION));
  const many = Array.from({ length: 9 }, (_, n) => part(`0.${9 - n}.0`, 'x')).join('\n');
  assert.deepEqual(newsOf(many, '0.9.0').map(({ version }) => version), ['0.9.0', '0.8.0', '0.7.0', '0.6.0', '0.5.0', '0.4.0']);
  const wrong: [string, RegExp][] = [['', /about nothing/], [part('0.5.0', 'x'), /about 0\.5\.0/], [part(VERSION), /no line/], [part(VERSION, ' '), /an empty one/], [part(VERSION, ...Array(MOST.lines + 1).fill('x')), /13 lines/],
    [part(VERSION, 'ữ'.repeat(MOST.letters + 1)), /201 letters/], [part(VERSION, 'x') + part('0.7.0', 'x'), /0\.7\.0 stands below 0\.6\.0/]];
  for (const [text, says] of wrong) assert.throws(() => newsOf(text, VERSION), says);
  assert.equal(newsOf(part(VERSION, 'ữ'.repeat(MOST.letters)), VERSION).length, 1);
});

test('the notes that lie here can go out as they are, whichever version comes next', () => {
  const text = readFileSync(join(REPOSITORY, 'docs/ban-moi.md'), 'utf8');
  const [, version = ''] = /^## (.+)$/m.exec(text) ?? [];
  assert.ok(newsOf(text, version).length > 0);
  assert.match(pageOf(version, '13.0', newsOf(text, version)[0]!.lines), /^## Tải về[^]*macOS 13 trở lên[^]*## Có gì mới\n\n- /);
});

test('the number of an installer for Windows stands in its words', () => {
  assert.deepEqual([versionIn(exeOf('0.5.0')), versionIn(Buffer.concat([Buffer.alloc(1), exeOf('1.20.3')])), versionIn(Buffer.from('MZ'))], ['0.5.0', '1.20.3', null]);
});
