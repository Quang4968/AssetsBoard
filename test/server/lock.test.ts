import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { suite, test, type TestContext } from 'node:test';
import { createLock, LOCK, OLD_LOCK, type Lock, type LockTimes } from '../../src/server/lock.ts';
import { openProject } from '../../src/server/project.ts';
import { item, later, listen, pageOf, png, serve, sleep, tempFolder, tree, until } from './help.ts';

const MAIN = join(import.meta.dirname, '../../src/server/main.ts');
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
/** Number of a process that has just ended. */
const deadPid = () => new Promise<number>((done) => {
  const child = spawn(process.execPath, ['-e', '']);
  child.once('exit', () => done(child.pid!));
});

// Each test has a server and a folder of its own, and mostly waits.
suite('the lock', { concurrency: true }, () => {
  test('two servers on one project: the second may only look until the first one stops', async (t) => {
    const first = await serve(t);
    const [one, lines] = [pageOf(first), [] as string[]];
    const second = await serve(t, first.project, { log: (line) => lines.push(line) });
    const two = pageOf(second);
    const events = await listen(t, second);
    assert.equal((await events.next('hello')).writer, true, 'nobody has written yet');

    const { board } = await one.create('Đồ chơi');
    assert.equal((await events.next('writer', 4500)).writer, false, 'sooner than the 5 s between two tries');
    assert.deepEqual([(await one.project()).writer, (await two.project()).writer], [true, false]);
    const before = tree(first.project);
    for (const [method, path, body] of [
      ['POST', 'boards', { name: 'Bếp' }], ['PUT', 'boards/do-choi', board], ['PUT', 'boards/do-choi/items', [item('Gấu')]],
      ['PUT', 'boards/do-choi/images/a.png', png()], ['PUT', 'boards/do-choi/exports/a.png', png()], ['DELETE', 'boards/do-choi'],
    ] as const) {
      const answer = await two.call(method, `/api/${path}`, body);
      assert.equal(answer.status, 423, path);
      assert.match(answer.json.error, /^Một cửa sổ khác đang sửa project này nên ở đây chỉ xem được\./);
    }
    assert.deepEqual(tree(first.project), before);
    assert.equal((await two.load('do-choi')).board.name, 'Đồ chơi');
    assert.equal((await (await listen(t, second, 'late')).next('hello')).writer, false);

    await first.stop();
    assert.equal((await events.next('writer', 6000)).writer, true);
    await two.create('Bếp');
    assert.equal(JSON.parse(readFileSync(join(first.project, 'asset-board', LOCK), 'utf8')).pid, process.pid);
    assert.deepEqual(lines.filter((line) => line.startsWith('lock')), ['lock: held by another server', 'lock: taken by this server']);
    await second.stop();
    assert.ok(!existsSync(join(first.project, 'asset-board', LOCK)));
  });

  test('a picture is for the window that shows its board', async (t) => {
    const project = tempFolder(t);
    const before = await serve(t, project);
    for (const name of ['Đồ chơi', 'Bếp']) await pageOf(before).create(name);
    await before.stop();
    const lock = join(project, 'asset-board', LOCK);

    const left = await serve(t, project);
    await pageOf(left).load('bep');
    const bep = await listen(t, left);
    mkdirSync(join(project, 'asset-board/boards/do-choi/inbox'));
    writeFileSync(join(project, 'asset-board/boards/do-choi/inbox/R001-s01.png'), png());
    assert.equal((await bep.next('inbox')).slug, 'do-choi');
    assert.ok(!existsSync(lock), 'it tells, but has nothing to write itself');

    const right = await serve(t, project);
    await pageOf(right).load('do-choi');
    assert.equal((await (await listen(t, right)).next('inbox')).slug, 'do-choi');
    assert.ok(existsSync(lock));
    assert.equal((await bep.next('writer')).writer, false);
    assert.equal((await pageOf(right).project()).writer, true);
  });

  test('a server that crashed does not keep the project closed', async (t) => {
    const project = tempFolder(t);
    const child = spawn(process.execPath, [MAIN, '--project', project], { stdio: ['ignore', 'pipe', 'ignore'] });
    later(t, () => child.kill('SIGKILL'));
    const { origin, address } = JSON.parse(String(await new Promise((done) => { child.stdout.once('data', done); }))) as { origin: string; address: string };
    const { token } = JSON.parse(Buffer.from(address.split('#ikame=')[1]!, 'base64url').toString()) as { token: string };
    await pageOf({ origin, token } as Parameters<typeof pageOf>[0]).create('Đồ chơi');

    const next = pageOf(await serve(t, project));
    assert.equal((await next.call('POST', '/api/boards', { name: 'Bếp' })).status, 423);
    const ended = new Promise((done) => { child.once('exit', done); });
    child.kill('SIGKILL');
    await ended;
    const lock = () => JSON.parse(readFileSync(join(project, 'asset-board', LOCK), 'utf8')) as { pid: number };
    assert.equal(lock().pid, child.pid, 'the crash left the lock behind');
    await next.create('Bếp');
    assert.equal(lock().pid, process.pid);
  });

  test('stopping lets writes that have begun finish', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    const big = 'x'.repeat(300_000);
    const writes = Array.from({ length: 30 }, (_, n) => page.call('PUT', '/api/boards/do-choi/items', [item(big, { id: `m${n}` })]).catch(() => null));
    await writes[0];
    await server.stop();
    const saved = (await Promise.all(writes)).flatMap((answer, n) => (answer?.status === 200 ? [`m${n}.json`] : []));
    const there = tree(join(project, 'asset-board/boards/do-choi/items'));
    assert.ok(saved.length > 0 && saved.every((name) => there.includes(name)), `${saved.length} saved, ${there.length} there`);
    assert.deepEqual(tree(project).filter((path) => path.endsWith('.tmp')), []);
  });

  test('whose lock counts', async (t) => {
    const project = tempFolder(t);
    const page = pageOf(await serve(t, project));
    const path = join(project, 'asset-board', LOCK);
    mkdirSync(join(project, 'asset-board'));
    const host = hostname();
    const locks: [string, unknown, boolean][] = [
      ['another machine, a moment ago', { pid: 1, host: 'may-ban-an', time: ago(50_000) }, false],
      ['another machine, more than a minute ago', { pid: 1, host: 'may-ban-an', time: ago(61_000) }, true],
      ['this machine, running', { pid: process.ppid, host, time: ago(50_000) }, false],
      ['this machine, running but silent', { pid: process.ppid, host, time: ago(61_000) }, true],
      ['this machine, gone', { pid: await deadPid(), host, time: ago(0) }, true],
      ['no process number', { pid: 0, host, time: ago(0) }, false],
      ['half written', '{"pid":', false],
      ['half written long ago', '{"pid":', true],
    ];
    for (const [n, [what, note, free]] of locks.entries()) {
      writeFileSync(path, typeof note === 'string' ? note : JSON.stringify(note));
      if (what.endsWith('long ago')) utimesSync(path, new Date(ago(61_000)), new Date(ago(61_000)));
      assert.equal((await page.project()).writer, free, what);
      const answer = await page.call('POST', '/api/boards', { name: `Board ${n}` });
      assert.equal(answer.status, free ? 200 : 423, what);
      if (what.startsWith('another machine') && !free) assert.match(answer.json.error, /^Máy “may-ban-an” đang sửa project này/);
    }
  });

  /** Locks with short times, in one folder. */
  function locks(t: TestContext, count: number, times: Partial<LockTimes> = {}) {
    const home = tempFolder(t);
    const told: boolean[][] = Array.from({ length: count }, () => []);
    const short = { refresh: 100, retry: 50, dead: 1000, alone: 1000, ...times };
    const all: Lock[] = told.map((list) => createLock(home, (writer) => list.push(writer), () => {}, short));
    for (const lock of all) later(t, () => lock.release());
    return { home, path: join(home, LOCK), told, all };
  }

  test('a lock is renewed while its server lives, and waited for by the others', async (t) => {
    const { path, told, all: [one, two] } = locks(t, 2, { dead: 30_000 });
    assert.ok(await one!.check() && !existsSync(path), 'asking leaves no trace');
    assert.ok(await one!.take());
    assert.equal(await two!.take(), false);
    const time = () => JSON.parse(readFileSync(path, 'utf8')).time as string;
    for (let n = 0; n < 3; n++) { const last = time(); await until(() => time() > last); }
    assert.deepEqual([await one!.take(), await two!.take()], [true, false]);
    await one!.release();
    await until(() => told[1]!.at(-1) === true);
    assert.deepEqual(told, [[], [false, true]]);
    assert.equal(await two!.take(), true);
    await two!.release();
    assert.deepEqual([await one!.take(), await two!.take(), existsSync(path)], [false, false, false], 'whoever has stopped takes nothing');
  });

  test('a program from before has the lock under another name, and that counts as long as it lives', async (t) => {
    const { home, path, told, all: [lock] } = locks(t, 1, { dead: 30_000 });
    const before = join(home, OLD_LOCK);
    const note = (time: string) => writeFileSync(before, JSON.stringify({ pid: 1, host: 'may-ban-an', time }));
    note(ago(0));
    assert.deepEqual([await lock!.check(), await lock!.take(), existsSync(path)], [false, false, false]);
    rmSync(before);
    await until(() => told[0]!.at(-1) === true);
    assert.deepEqual([await lock!.take(), existsSync(path)], [true, true]);
    await lock!.release();
    const other = locks(t, 1).all[0]!;
    assert.equal(await other.take(), true);

    const { home: left, all: [next] } = locks(t, 1);
    writeFileSync(join(left, OLD_LOCK), JSON.stringify({ pid: 1, host: 'may-ban-an', time: ago(61_000) }));
    assert.equal(await next!.take(), true, 'one that was left behind holds nobody up');
  });

  test('of several servers that want a dead lock only one gets it', async (t) => {
    for (let round = 0; round < 10; round++) {
      const { path, all } = locks(t, 6, { retry: 60_000, refresh: 60_000, dead: 60_000 });
      writeFileSync(path, JSON.stringify({ pid: 1, host: 'may-ban-an', time: ago(61_000) }));
      // One that came while another was at work may have to ask again. Never do two believe that they have it.
      const first = await Promise.all(all.map((lock) => lock.take()));
      assert.ok(first.filter(Boolean).length <= 1, `${first.filter(Boolean).length} at once`);
      const got = await Promise.all(all.map((lock) => lock.take()));
      assert.equal(got.filter(Boolean).length, 1);
      assert.deepEqual(await Promise.all(all.map((lock) => lock.take())), got);
    }
  });

  test('a window whose page is closed lets another one write after a while, and waits for nothing itself', async (t) => {
    const [folder, ALONE] = [tempFolder(t), 500];
    const path = join(folder, 'asset-board', LOCK);
    /** A program with the project open, and the lines of its pages. */
    const program = (page: string) => {
      const times = { refresh: 60, retry: 30, dead: 30_000, alone: ALONE };
      const project = openProject(folder, { readKey: '', opens: false, usual: 'chat' }, () => {}, 60_000, times);
      later(t, () => project.stop());
      const told: boolean[] = [];
      /** A page comes. What it gives back closes the page and says when. */
      const visit = async () => {
        const line = Object.assign(new PassThrough(), { writeHead: () => line });
        line.on('data', (data) => { const [, writer] = /"writer":(\w+)/.exec(String(data)) ?? []; if (writer) told.push(writer === 'true'); });
        project.events.join(page, line as unknown as ServerResponse, { type: 'hello', writer: await project.writer() });
        return () => { line.destroy(); return performance.now(); };
      };
      const reader = { page, sent: () => {} };
      return { told, visit, write: (name: string) => project.createBoard(reader, name, null), writer: () => project.writer() };
    };
    const [one, two] = [program('one'), program('two')];
    const leave = await one.visit();
    await one.write('Đồ chơi');
    await sleep(ALONE * 1.5);
    assert.ok(existsSync(path), 'as long as its page is there');
    const leaveToo = await two.visit();
    await assert.rejects(two.write('Bếp'), { status: 423 });
    assert.deepEqual(two.told, [false]);

    const left = leave();
    await until(() => two.told.at(-1) === true);
    const waited = performance.now() - left;
    assert.ok(waited >= ALONE && waited < ALONE + 1500, `${waited} ms`);
    await two.write('Bếp');
    assert.equal(await one.writer(), false);

    // Two that nobody looks at do not hand it to each other for ever.
    leaveToo();
    await until(() => !existsSync(path));
    for (let n = 0; n < 40; n++) { await sleep(10); assert.ok(!existsSync(path)); }
    // The next change takes it, also without a page, and gives it back again.
    await one.write('Vườn');
    await sleep(ALONE / 5);
    assert.ok(existsSync(path));
    await assert.rejects(two.write('Kho'), { status: 423 });
    await until(() => !existsSync(path));
    const back = await two.visit();
    await two.write('Kho');
    await sleep(ALONE * 1.5);
    assert.ok(existsSync(path));
    back();
  });

  test('a server that lost its lock while the computer slept writes nothing more', async (t) => {
    const { path, told, all: [lock] } = locks(t, 1);
    assert.ok(await lock!.take());
    const other = JSON.stringify({ pid: 1, host: 'may-ban-an', time: ago(0), server: 'x' });
    writeFileSync(path, other);
    assert.equal(await lock!.take(), false);
    assert.match(lock!.refusal().message, /may-ban-an/);
    await until(() => told[0]!.length === 1);
    assert.equal(readFileSync(path, 'utf8'), other, 'the lock of the other one stays');
    await until(() => told[0]!.length === 2, 5000);
    assert.deepEqual(told[0], [false, true], 'and is taken over when it is dead');

    // Somebody cleaned up with Git: the lock comes back.
    rmSync(path);
    await until(() => existsSync(path));
    assert.equal(told[0]!.length, 2);
  });
});
