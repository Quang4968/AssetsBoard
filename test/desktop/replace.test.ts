/** How a new version takes the place of this one: where it goes, and on a Mac the swap itself, with folders that stand for apps. */
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { BESIDE, prepare, SWAP, where, type Preparing } from '../../desktop/replace.mjs';
import { tempFolder, until } from '../server/help.ts';

const isMac = process.platform === 'darwin';
const NO_MAC = !isMac && 'only a Mac has these programs';
const NO_SHELL = process.platform === 'win32' && 'Windows has no /bin/sh';
const NOT_YOURS = /^Tài khoản này không được thay app trong thư mục Applications/;

/** A folder that looks like an app from outside. */
function appAt(path: string, version = '0.5.0', identifier = 'local.asset-board'): string {
  mkdirSync(join(path, 'Contents'), { recursive: true });
  writeFileSync(join(path, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${identifier}</string><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>\n`);
  return path;
}
/** The system says no to these paths, with this word. */
const refusing = (code: string, ...paths: string[]) => async (path: string) => { if (paths.includes(path)) throw Object.assign(new Error(code), { code }); };

suite('where the new version goes', { concurrency: true }, () => {
  test('in the place of the one that runs, under the name that has', async (t) => {
    const app = appAt(join(tempFolder(t), 'Bảng của Lan.app'));
    assert.deepEqual(await where({ app, onMac: true }), { obstacle: null, isMoving: false, target: app });
  });

  test('started from the dmg, or from the place by chance that macOS gives to an app of a browser: into the Applications folder', { skip: NO_MAC }, async (t) => {
    const [applications, dmg] = [tempFolder(t), appAt(join(tempFolder(t), 'Asset Board.app'))];
    const target = join(applications, 'Asset Board.app');
    const moved = { obstacle: null, isMoving: true, target };
    const lost = '/private/var/folders/x/T/AppTranslocation/0A1B/d/Asset Board.app';
    const from = [{ app: dmg, write: refusing('EROFS', dmg) }, { app: lost }].map((one) => ({ ...one, applications, onMac: true }));
    for (const one of from) assert.deepEqual(await where(one), moved, one.app);
    appAt(target, '0.4.0');
    for (const one of from) assert.deepEqual(await where(one), moved, 'an older one lies there');
    for (const other of ['com.example.other', '']) {
      rmSync(target, { recursive: true });
      appAt(target, '9.0.0', other);
      for (const one of from) assert.match((await where(one)).obstacle!, NOT_YOURS, 'an app of somebody else has that name');
    }
    rmSync(target, { recursive: true });
    for (const one of from) assert.match((await where({ ...one, write: async () => { throw Object.assign(new Error(), { code: 'EACCES' }); } })).obstacle!, NOT_YOURS);
  });

  test('without the right to write there it is for somebody else to do', { skip: NO_SHELL }, async (t) => {
    const applications = tempFolder(t);
    const app = appAt(join(applications, 'Asset Board.app'));
    for (const path of [app, applications]) assert.match((await where({ app, applications, write: refusing('EACCES', path), onMac: true })).obstacle!, NOT_YOURS, path);
    if (process.getuid?.() === 0) return;
    chmodSync(applications, 0o555);
    try { assert.match((await where({ app, applications, onMac: true })).obstacle!, NOT_YOURS, 'as the system itself says it'); } finally { chmodSync(applications, 0o755); }
  });

  test('on Windows only what the installer has put there is replaced', async (t) => {
    const app = tempFolder(t);
    assert.match((await where({ app, onMac: false })).obstacle!, /^Bản này không tự lên bản mới được nữa/);
    writeFileSync(join(app, 'asset-board-files.txt'), 'x');
    assert.deepEqual(await where({ app, onMac: false }), { obstacle: null, isMoving: false, target: app });
  });
});

suite('the swap on a Mac', { concurrency: true, skip: NO_SHELL }, () => {
  const gone = NO_SHELL ? 0 : spawnSync('/bin/sh', ['-c', 'exit 0']).pid;
  /** An app is a folder with a file that says its version. `takes`: this version takes the note away when it is opened. */
  function stage(t: TestContext, { old = '0.5.0' as string | null, next = '0.6.0' as string | null, takes = '0.6.0' } = {}) {
    // A blank, a quote and what a shell takes for a command.
    const home = join(tempFolder(t), `Của "Lan" $(touch hacked) 'x' $HOME`);
    const [app, beside, note, opened] = [join(home, 'Asset Board.app'), join(home, BESIDE), join(home, 'begun.json'), join(home, 'opened.txt')];
    const put = (path: string, version: string) => { mkdirSync(path, { recursive: true }); writeFileSync(join(path, 'version'), version); };
    mkdirSync(beside, { recursive: true });
    if (old) put(app, old);
    if (next) put(join(beside, 'new.app'), next);
    writeFileSync(note, '{}');
    const read = (path: string) => (existsSync(join(path, 'version')) ? readFileSync(join(path, 'version'), 'utf8') : null);
    const opener = join(home, 'open.sh');
    writeFileSync(opener, `v=$(cat "$1/version" 2>/dev/null); echo "$v" >> "$2"; [ "$v" = "$4" ] && rm -f "$3"; exit 0\n`);
    /** `pid`: what it waits for. Something that is not there any more: the app has ended. */
    const lock = join(home, 'SingletonLock');
    const args = (pid: number, patience = 1) => ['-c', SWAP, 'asset-board-swap', String(pid), app, beside, note, String(patience), lock, '/bin/sh', opener, app, opened, note, takes];
    return {
      home, app, beside, note, lock, put, args, hasNote: () => existsSync(note), run: () => spawnSync('/bin/sh', args(gone), { cwd: home }).status,
      now: () => ({ app: read(app), old: read(join(beside, 'old.app')), new: read(join(beside, 'new.app')), opened: existsSync(opened) ? readFileSync(opened, 'utf8').trim().split('\n') : [] }),
    };
  }

  test('the new one takes the place, is opened, and the old one waits beside it', (t) => {
    const { run, now, hasNote, home } = stage(t);
    assert.equal(run(), 0);
    assert.deepEqual([now(), hasNote()], [{ app: '0.6.0', old: '0.5.0', new: null, opened: ['0.6.0'] }, false]);
    assert.equal(existsSync(join(home, 'hacked')), false, 'a name is never a command');
  });

  test('nothing moves as long as the app runs', async (t) => {
    const { args, now, home } = stage(t);
    const running = spawn('/bin/sh', ['-c', 'read x'], { stdio: ['pipe', 'ignore', 'ignore'] });
    const swap = spawn('/bin/sh', args(running.pid!), { cwd: home, stdio: 'ignore' });
    const ended = new Promise((done) => { swap.on('exit', done); });
    await new Promise((done) => { setTimeout(done, 600); });
    assert.deepEqual(now(), { app: '0.5.0', old: null, new: '0.6.0', opened: [] });
    running.stdin.end();
    assert.equal(await ended, 0);
    assert.equal(now().app, '0.6.0');
  });

  test('a new one that does not start makes room for the old one again', (t) => {
    const { run, now, hasNote } = stage(t, { takes: 'none' });
    assert.equal(run(), 1);
    assert.deepEqual([now(), hasNote()], [{ app: '0.5.0', old: null, new: '0.6.0', opened: ['0.6.0', '0.5.0'] }, true], 'and the note tells the old one of it');
  });

  test('a new one that is only slow is never pulled away from under itself, and when it ends after all the old one is back', async (t) => {
    for (const takes of [true, false]) {
      const { args, now, home, note, lock } = stage(t, { takes: 'none' });
      const slow = spawn('/bin/sh', ['-c', 'read x'], { stdio: ['pipe', 'ignore', 'ignore'] });
      symlinkSync(`my-mac.local-${slow.pid}`, lock);
      const swap = spawn('/bin/sh', args(gone), { cwd: home, stdio: 'ignore' });
      const ended = new Promise((done) => { swap.on('exit', done); });
      await new Promise((done) => { setTimeout(done, 3500); });
      assert.deepEqual([now().app, now().old], ['0.6.0', '0.5.0'], 'long after its patience');
      if (takes) rmSync(note); else slow.stdin.end();
      assert.equal(await ended, takes ? 0 : 1);
      assert.equal(now().app, takes ? '0.6.0' : '0.5.0');
      if (takes) slow.stdin.end();
    }
  });

  test('a new one that is not there leaves the old one', (t) => {
    const { run, now } = stage(t, { next: null });
    assert.equal(run(), 1);
    assert.deepEqual(now(), { app: '0.5.0', old: null, new: null, opened: ['0.5.0'] });
  });

  test('where nothing was before it just goes there, and there is nothing to come back', (t) => {
    assert.deepEqual((({ run, now }) => [run(), now()])(stage(t, { old: null })), [0, { app: '0.6.0', old: null, new: null, opened: ['0.6.0'] }]);
    assert.deepEqual((({ run, now }) => [run(), now().app])(stage(t, { old: null, takes: 'none' })), [0, '0.6.0']);
  });

  /** `mv` would put the app into the folder of that name, and there would be no app any more. */
  test('something that still lies in the place of the old one is never moved into', (t) => {
    const { run, now, put, beside } = stage(t);
    put(join(beside, 'old.app'), '0.4.0');
    assert.equal(run(), 1);
    assert.deepEqual(now(), { app: '0.5.0', old: '0.4.0', new: '0.6.0', opened: ['0.5.0'] });
    assert.equal(existsSync(join(beside, 'old.app/Asset Board.app')), false);
  });

  test('it gives other names and deletes nothing', () => { assert.doesNotMatch(SWAP, /\brm\b|rmdir|unlink|delete|ditto|cp /); });
});

suite('making a Mac ready', { skip: NO_MAC }, () => {
  /** A dmg with an app in it. `isQuick`: made in no time, but the signature of what is in it does not hold any more. */
  function image(work: string, { version = '0.6.0', identifier = 'local.asset-board', isSigned = true, isQuick = false } = {}): string {
    const [inside, file] = [join(work, 'inside'), join(work, 'new.dmg')];
    const app = appAt(join(inside, 'Asset Board.app'), version, identifier);
    mkdirSync(join(app, 'Contents/MacOS'));
    execFileSync('/usr/bin/plutil', ['-insert', 'CFBundleExecutable', '-string', 'Asset Board', join(app, 'Contents/Info.plist')]);
    writeFileSync(join(app, 'Contents/MacOS/Asset Board'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    if (isSigned) execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', app], { stdio: 'ignore' });
    const how = isQuick ? ['makehybrid', '-hfs', '-default-volume-name', 'Asset Board', '-o', file, inside] : ['create', '-volname', 'Asset Board', '-srcfolder', inside, '-fs', 'HFS+', '-format', 'UDZO', file];
    execFileSync('/usr/bin/hdiutil', how, { stdio: 'ignore' });
    return file;
  }
  /** The good one takes some seconds, and all tests share it. */
  let good: Buffer | null = null;
  function stage(t: TestContext, made?: Parameters<typeof image>[1]) {
    const work = realpathSync(tempFolder(t));
    const file = join(work, 'new.dmg');
    if (made) image(work, made); else { good ??= readFileSync(image(work)); writeFileSync(file, good); }
    const [applications, folder] = [join(work, 'Applications'), join(work, 'updates')];
    const own = appAt(join(applications, 'Asset Board.app'));
    mkdirSync(folder);
    const what: Preparing = { file, version: '0.6.0', folder, note: join(folder, 'begun.json'), app: own, applications };
    return { what, own, beside: join(applications, BESIDE), mount: join(folder, 'mount') };
  }
  const isMounted = (mount: string) => execFileSync('/sbin/mount', { encoding: 'utf8' }).includes(mount);

  test('the new app lies beside the old one, whole, and nothing of the dmg stays; going back leaves nothing', async (t) => {
    const { what, own, beside, mount } = stage(t);
    // What an update that broke off has left.
    appAt(join(beside, 'old.app'), '0.3.0');
    const { drop } = await prepare(what);
    assert.match(readFileSync(join(beside, 'new.app/Contents/Info.plist'), 'latin1'), /0\.6\.0/);
    assert.deepEqual([existsSync(join(beside, 'old.app')), isMounted(mount)], [false, false]);
    assert.match(readFileSync(join(own, 'Contents/Info.plist'), 'utf8'), /0\.5\.0/);
    await drop();
    assert.deepEqual([existsSync(beside), existsSync(own)], [false, true]);
  });

  test('another number, another app, one with a hole or a file that is no dmg is not made ready, and says so', async (t) => {
    const cases = { 'another number': stage(t, { version: '0.6.1', isQuick: true }), 'another app': stage(t, { identifier: 'com.example.other', isQuick: true }), 'no signature': stage(t, { isSigned: false }), 'no dmg': stage(t) };
    writeFileSync(cases['no dmg'].what.file, 'this is no dmg');
    for (const [name, { what, own, beside, mount }] of Object.entries(cases)) {
      const error: Error = await prepare(what).then(() => assert.fail(name), (failed) => failed);
      assert.deepEqual([error.name, error.message], ['Trouble', 'Chưa chuẩn bị được bản mới. Thử cài lại; vẫn không được thì tải bộ cài về cài đè lên.'], name);
      assert.ok(error.cause, 'for the log');
      assert.deepEqual([existsSync(beside), existsSync(own), isMounted(mount)], [false, true, false], name);
    }
  });

  test('when what lies beside the app cannot be taken away nothing is started', { skip: process.getuid?.() === 0 && 'root may do everything' }, async (t) => {
    const { what, own, beside } = stage(t);
    const old = appAt(join(beside, 'old.app'), '0.3.0');
    chmodSync(old, 0o555);
    try {
      await assert.rejects(prepare(what), /Chưa chuẩn bị được bản mới/);
      assert.deepEqual([existsSync(old), existsSync(join(beside, 'new.app')), existsSync(own)], [true, false, true]);
    } finally { chmodSync(old, 0o755); }
    const ready = await prepare(what);
    appAt(join(beside, 'old.app'), '0.3.0');
    await assert.rejects(ready.start(), /Chưa chuẩn bị được bản mới/, 'and also when something came there meanwhile');
  });

  test('what is started goes on by itself, waits for this process, and opens what it was told', async (t) => {
    const { what, own, beside } = stage(t);
    // It would wait for the test itself, so that one is played by a process of its own.
    const code = `import { prepare } from ${JSON.stringify(new URL('../../desktop/replace.mjs', import.meta.url).href)};
      const { start } = await prepare({ ...${JSON.stringify({ ...what, patience: 1 })}, opener: (app) => ['/usr/bin/touch', ${JSON.stringify(join(what.folder, 'opened'))}] }); await start(); console.log('started');`;
    const { stdout, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
    assert.equal(stdout.trim(), 'started', stderr);
    await until(() => existsSync(join(what.folder, 'opened')));
    assert.match(readFileSync(join(own, 'Contents/Info.plist'), 'latin1'), /0\.6\.0/);
    assert.match(readFileSync(join(beside, 'old.app/Contents/Info.plist'), 'utf8'), /0\.5\.0/);
  });
});

test('Windows that does not let the installer run says so in a sentence', { skip: process.platform !== 'win32' && 'only Windows refuses like this' }, async (t) => {
  const file = join(tempFolder(t), 'Asset-Board-0.6.0-windows.exe');
  writeFileSync(file, 'this is no program');
  const { start } = await prepare({ file, version: '0.6.0', folder: tempFolder(t), note: 'x' });
  await assert.rejects(start(), /^Trouble: Windows hoặc phần mềm diệt virus không cho chạy bộ cài/);
});
