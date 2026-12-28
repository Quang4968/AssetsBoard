import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import type { HostStart } from '../../src/shared/types.ts';
import { LOCK } from '../../src/server/lock.ts';
import { startServer } from '../../src/server/server.ts';
import { item, later, listen, pageOf, tempFolder, until } from './help.ts';

const MAIN = join(import.meta.dirname, '../../src/server/main.ts');

/** Runs main.ts the way a host does and collects what it says. */
function run(t: TestContext, args: string[], token?: string) {
  const env = { ...process.env, ...(token !== undefined && { ASSET_BOARD_TOKEN: token }) };
  const child: ChildProcess = spawn(process.execPath, [MAIN, ...args], { stdio: ['pipe', 'pipe', 'pipe'], env });
  later(t, () => child.kill('SIGKILL'));
  const said = { out: '', err: '' };
  child.stdout!.on('data', (data) => { said.out += data; });
  child.stderr!.on('data', (data) => { said.err += data; });
  const ended = new Promise<number | null>((done) => { child.on('close', (code) => done(code)); });
  /** Waits for the line and opens a page with it. */
  async function open() {
    await until(() => said.out.includes('\n'), 5000);
    const { origin, address, token } = JSON.parse(said.out) as { origin: string; address: string; token: string };
    const start = JSON.parse(Buffer.from(address.split('#ikame=')[1]!, 'base64url').toString()) as HostStart;
    assert.equal(token, start.token);
    return { origin, address, start, page: pageOf({ origin, token: start.token } as Parameters<typeof pageOf>[0]) };
  }
  return { child, said, ended, open };
}

suite('the command line', { concurrency: true }, () => {
  test('says where it is in one line and ends cleanly on a signal', { skip: process.platform === 'win32' && 'Windows has no such signals' }, async (t) => {
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
      const project = tempFolder(t);
      const { child, said, ended, open } = run(t, ['--project', project, '--frame-ancestors', 'vscode-webview:  vscode-file:']);
      const { origin, address, start, page } = await open();
      assert.match(address, new RegExp(`^${origin}/web/index\\.html#ikame=[\\w-]+$`));
      assert.deepEqual(Object.keys(start), ['token']);
      assert.match((await fetch(`${origin}/web/index.html`)).headers.get('content-security-policy')!, /frame-ancestors vscode-webview: vscode-file:$/);
      await page.create('Đồ chơi');
      assert.ok(existsSync(join(project, 'asset-board', LOCK)));

      // The page is closed together with the server: its last change still comes through.
      const events = await listen(t, { origin, token: start.token } as Parameters<typeof listen>[1]);
      await events.next('hello');
      events.close();
      child.kill(signal);
      await until(() => said.err.includes('stopping'));
      await page.ok('PUT', '/api/boards/do-choi/items', [item('Gấu', { id: 'gau' })]);
      assert.equal(await ended, 0);
      assert.ok(existsSync(join(project, 'asset-board/boards/do-choi/items/gau.json')));
      assert.ok(!existsSync(join(project, 'asset-board', LOCK)));
      assert.equal(said.out.trim().split('\n').length, 1);
      assert.ok(!said.err.includes(start.token));
    }
  });

  test('ends with its host when asked to', async (t) => {
    const [bound, free] = [tempFolder(t), tempFolder(t)];
    const withParent = run(t, ['--project', bound, '--with-parent']);
    const alone = run(t, ['--project', free]);
    await (await withParent.open()).page.create('Đồ chơi');
    const { page } = await alone.open();
    withParent.child.stdin!.end();
    alone.child.stdin!.end();
    assert.equal(await withParent.ended, 0);
    assert.ok(!existsSync(join(bound, 'asset-board', LOCK)));
    assert.equal((await page.project()).writer, true, 'without the option it stays');
  });

  test('started again with the key of the run before, it knows a page that is still open', async (t) => {
    const project = tempFolder(t);
    const first = run(t, ['--project', project]);
    const { page, start: { token } } = await first.open();
    const { board } = await page.create('Đồ chơi');
    first.child.kill('SIGKILL');
    await first.ended;
    const second = run(t, ['--project', project], token);
    const { origin, start } = await second.open();
    assert.equal(start.token, token);
    // On the same port, unless somebody else took it meanwhile.
    const open = pageOf({ origin, token } as Parameters<typeof pageOf>[0]);
    await open.load('do-choi');
    await open.ok('PUT', '/api/boards/do-choi', { ...board, name: 'Đồ chơi gỗ' });
    assert.ok(!second.said.err.includes(token));
    const wrong = run(t, ['--project', project], 'abc');
    assert.equal(await wrong.ended, 1);
    assert.match(wrong.said.err, /token: not the one of an earlier run/);
    const { start: other } = await run(t, ['--project', tempFolder(t)], '').open();
    assert.ok(other.token.length === 43 && other.token !== token, 'an empty one is none');
  });

  test('says what is wrong with its options', async (t) => {
    const project = tempFolder(t);
    const taken = createServer().listen(0, '127.0.0.1');
    later(t, () => taken.close());
    await new Promise((done) => { taken.once('listening', done); });
    const { port } = taken.address() as AddressInfo;
    const cases: [string[], number, RegExp][] = [
      [[], 2, /--project is missing[\s\S]*usage/],
      [['--project', project, '--what'], 2, /usage/],
      [['--project', project, '--port', 'x'], 2, /--port/],
      [['--project', project, '--port', String(port)], 1, /EADDRINUSE/],
      [['--project', project, '--frame-ancestors', "'self';"], 1, /frame-ancestors/],
      [['--project', join(project, 'none')], 1, /Không thấy thư mục project/],
    ];
    await Promise.all(cases.map(async ([args, code, words]) => {
      const { said, ended } = run(t, args);
      assert.deepEqual([await ended, said.out], [code, ''], args.join(' '));
      assert.match(said.err, words);
    }));
  });

  test('a project has the same port each time, unless another program took it', async (t) => {
    const start = async (project: string, port?: number) => {
      const server = await startServer({ project, port });
      later(t, () => server.stop());
      return { project, port: Number(new URL(server.origin).port), stop: server.stop };
    };
    const isUsual = ({ port }: { port: number }) => port >= 20_000 && port < 30_000;
    // Somebody else may have one of them just now, but not all.
    const [first, second] = (await Promise.all(Array.from({ length: 4 }, () => start(tempFolder(t))))).filter(isUsual);
    assert.ok(first && second, 'each project has its own');
    assert.ok(!isUsual(await start(first.project)), 'any free one, when it is taken');
    await assert.rejects(start(first.project, first.port), { code: 'EADDRINUSE' }, 'whoever names a port gets that one or none');
    await first.stop();
    assert.equal((await start(first.project)).port, first.port);
    assert.ok(!isUsual(await start(tempFolder(t), 0)));
  });

  test('the address carries what the page should start with', async (t) => {
    const server = await startServer({ project: tempFolder(t) });
    later(t, () => server.stop());
    const start = JSON.parse(Buffer.from(server.address({ theme: 'dark', board: 'do-choi' }).split('#ikame=')[1]!, 'base64url').toString()) as HostStart;
    assert.deepEqual(start, { token: server.token, theme: 'dark', board: 'do-choi' });
    await server.stop();
    await server.stop();
    await assert.rejects(fetch(server.origin));
  });
});
