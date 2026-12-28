/** Who may ask the server, with which key, and what every answer carries. */
import assert from 'node:assert/strict';
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { createKeys } from '../../src/server/keys.ts';
import { startServer } from '../../src/server/server.ts';
import type { Update } from '../../src/shared/types.ts';
import { NO_LINKS, pageOf, png, raw, serve, tempFolder } from './help.ts';

const CSP = "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; "
  + "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors ";

/** A build with one file of each kind. */
function dist(t: TestContext): string {
  const folder = tempFolder(t);
  const files = {
    'web/index.html': '<p>trang</p>', 'web/main.js': 'web', 'web/styles/base.css': 'css', 'core/ids.js': 'core', 'shared/types.js': 'shared',
    'server/server.js': 'SECRET', 'web/notes.txt': 'SECRET', 'package.json': 'SECRET',
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(folder, path, '..'), { recursive: true });
    writeFileSync(join(folder, path), text);
  }
  return folder;
}

/** Resolves to true when something answers there. */
const answers = (host: string, port: number, timeout = 500) => new Promise<boolean>((done) => {
  const line = connect({ host, port, timeout }, () => { line.destroy(); done(true); });
  line.on('error', () => done(false)).on('timeout', () => { line.destroy(); done(false); });
});

suite('access', { concurrency: true }, () => {
  test('only this machine can connect, by 127.0.0.1', async (t) => {
    const { hostname, port } = new URL((await serve(t)).origin);
    assert.equal(hostname, '127.0.0.1');
    assert.equal(await answers('127.0.0.1', Number(port), 10_000), true);
    const all = Object.values(networkInterfaces()).flatMap((list) => list ?? []).map(({ address }) => address);
    for (const address of all.filter((one) => one !== '127.0.0.1' && !one.startsWith('fe80'))) {
      assert.equal(await answers(address, Number(port)), false, address);
    }
  });

  test('a request for another host or from another site is refused', async (t) => {
    const server = await serve(t, undefined, { dist: dist(t) });
    const { port, host } = new URL(server.origin);
    const get = async (path: string, headers: Record<string, string>) =>
      (await raw(server.origin, 'GET', path, { authorization: `Bearer ${server.token}`, ...headers })).status;

    const hosts = ['evil.example', `evil.example:${port}`, '127.0.0.1', '127.0.0.1:1', `127.0.0.1.evil.example:${port}`, `[::1]:${port}`];
    for (const name of hosts) for (const path of ['/web/index.html', '/api/project']) assert.equal(await get(path, { host: name }), 403, `${name} ${path}`);
    for (const name of [host, `localhost:${port}`, `LOCALHOST:${port}`]) assert.equal(await get('/api/project', { host: name }), 200, name);

    for (const origin of ['https://evil.example', 'null', `https://127.0.0.1:${port}`, 'http://127.0.0.1:1', '']) {
      for (const path of ['/web/index.html', '/api/project', '/img/a.png']) assert.equal(await get(path, { origin }), 403, `${origin} ${path}`);
    }
    for (const origin of [server.origin, `http://localhost:${port}`]) assert.equal(await get('/api/project', { origin }), 200, origin);
  });

  test('every answer carries the protecting headers and none for other sites', async (t) => {
    const server = await serve(t, undefined, { dist: dist(t), frameAncestors: ['vscode-webview:', 'vscode-file:'] });
    const authorization = `Bearer ${server.token}`;
    const foreign = { authorization, origin: 'https://evil.example', 'access-control-request-method': 'PUT' };
    const asked = ['GET /', 'GET /web/index.html', 'GET /nothing.js', 'GET /api/project', 'GET /img/a.png', 'OPTIONS /api/project', 'POST /api/nothing'];
    for (const line of asked) {
      const [method, path] = line.split(' ') as [string, string];
      for (const sent of [{}, { authorization }, foreign]) {
        const { headers } = await raw(server.origin, method, path, sent as Record<string, string>);
        assert.equal(headers['content-security-policy'], `${CSP}vscode-webview: vscode-file:`, line);
        assert.equal(headers['x-content-type-options'], 'nosniff');
        assert.equal(headers['referrer-policy'], 'no-referrer');
        assert.deepEqual(Object.keys(headers).filter((name) => name.startsWith('access-control')), []);
      }
    }
    const alone = await serve(t, undefined, { dist: dist(t) });
    assert.equal((await raw(alone.origin, 'GET', '/web/index.html')).headers['content-security-policy'], `${CSP}'self'`);
    await assert.rejects(startServer({ project: tempFolder(t), frameAncestors: ["'self'; script-src *"] }), /frame-ancestors/);
  });

  test('only the page is served from the build', async (t) => {
    const folder = dist(t);
    if (!NO_LINKS) {
      symlinkSync(join(folder, 'server/server.js'), join(folder, 'web/linked.js'));
      symlinkSync(join(folder, 'server'), join(folder, 'web/linked'));
    }
    const server = await serve(t, undefined, { dist: folder });
    const start = await raw(server.origin, 'GET', '/');
    assert.deepEqual([start.status, start.headers.location], [302, '/web/index.html']);
    const types = {
      '/web/index.html': 'text/html', '/web/main.js?v=1': 'text/javascript', '/web/styles/base.css': 'text/css',
      '/core/ids.js': 'text/javascript', '/shared/types.js': 'text/javascript',
    };
    for (const [path, type] of Object.entries(types)) {
      const answer = await raw(server.origin, 'GET', path);
      assert.deepEqual([answer.status, answer.headers['content-type']], [200, `${type}; charset=utf-8`], path);
    }
    for (const path of [
      '/server/server.js', '/package.json', '/web', '/web/', '/web/styles', '/web/notes.txt', '/web/linked.js', '/web/linked/server.js',
      '/web/none.js', '/web//main.js', '/web/../server/server.js', '/web/%2e%2e/server/server.js', '/web/..%2fserver%2fserver.js',
    ]) {
      const answer = await raw(server.origin, 'GET', path);
      assert.ok(answer.status === 404 || answer.status === 400, `${path} ${answer.status}`);
      assert.doesNotMatch(answer.text, /SECRET/);
    }
    assert.equal((await raw(server.origin, 'PUT', '/web/index.html')).status, 405);
  });

  test('the token opens everything, the read key only pictures and events', async (t) => {
    const server = await serve(t);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    await page.ok('PUT', '/api/boards/do-choi/images/a.png', png());
    const { readKey } = await page.project();
    for (const key of [server.token, readKey]) assert.equal(Buffer.from(key, 'base64url').length, 32);

    const status = async (method: string, path: string, headers: Record<string, string> = {}) => (await raw(server.origin, method, path, headers)).status;
    const { token } = server;
    assert.equal(await status('GET', '/api/project'), 401);
    for (const wrong of ['', 'Bearer', 'Bearer ', `Bearer ${token}x`, `Bearer ${token.slice(1)}`, `Bearer ${readKey}`, `Basic ${token}`, token]) {
      assert.equal(await status('GET', '/api/project', { authorization: wrong }), 401, wrong);
    }
    const picture = '/img/boards/do-choi/images/a.png';
    assert.equal(await status('GET', `${picture}?k=${readKey}`), 200);
    for (const key of ['', '?k=', `?k=${token}`, `?k=${readKey}x`, `?key=${readKey}`]) {
      for (const path of [picture, '/api/events']) assert.equal(await status('GET', path + key), 401, path + key);
    }
    const calls = ['GET project', 'GET boards/do-choi', 'PUT boards/do-choi', 'DELETE boards/do-choi', 'GET boards/do-choi/inbox', 'PUT events', 'POST events'];
    for (const call of calls) {
      const [method, path] = call.split(' ') as [string, string];
      assert.equal(await status(method, `/api/${path}?k=${readKey}`), 401, call);
    }
    for (const method of ['PUT', 'DELETE', 'POST']) assert.equal(await status(method, `${picture}?k=${readKey}`), 405, method);
    assert.deepEqual((await page.load('do-choi')).problems, []);

    const [one, two] = [createKeys(), createKeys()];
    assert.ok(one.token !== two.token && one.readKey !== two.readKey);
    assert.ok(one.isToken(`Bearer ${one.token}`) && !one.isToken(`Bearer ${two.token}`) && !one.isToken(undefined));
    assert.ok(one.isReadKey(one.readKey) && !one.isReadKey(two.readKey) && !one.isReadKey(null));
  });

  test('nothing that is told or written down holds a key, also not in the letters that the address of the page has it in', async (t) => {
    const server = await serve(t);
    const { hide, readKey } = createKeys(server.token);
    // So Electron says it when the page does not come.
    assert.equal(hide(`ERR_FAILED (-2) loading '${server.address({ theme: 'dark' })}'`), `ERR_FAILED (-2) loading '${server.origin}/web/index.html'`);
    assert.equal(hide(`Bearer ${server.token}, ?k=${readKey}`), 'Bearer ***, ?k=***');
  });

  test('with the key of an earlier run a page that is still open goes on', async (t) => {
    const first = await serve(t);
    const { board } = await pageOf(first).create('Đồ chơi');
    const { readKey } = await pageOf(first).project();
    await first.stop();
    const second = await serve(t, first.project, { token: first.token });
    // The page still holds its key, its id and the key in the addresses of its pictures. What it has seen it has to read again.
    const page = pageOf({ ...second, token: first.token });
    assert.equal((await page.project()).readKey, readKey);
    assert.equal((await page.call('PUT', '/api/boards/do-choi', board)).status, 412);
    await page.load('do-choi');
    await page.ok('PUT', '/api/boards/do-choi', board);

    assert.notEqual((await serve(t)).token, first.token, 'nobody else gets it');
    for (const token of ['', 'abc', `${first.token}x`, `${first.token.slice(1)}/`]) {
      await assert.rejects(startServer({ project: first.project, token }), /token/);
    }
  });

  test('the keys never reach a log or an error text', async (t) => {
    const said: string[] = [];
    const server = await serve(t, undefined, { log: (line) => said.push(line) });
    const page = pageOf(server);
    await page.create('Đồ chơi');
    const { readKey } = await page.project();
    const texts: string[] = [];
    for (const key of [server.token, readKey]) {
      const paths = [
        `/${key}`, `/${key}/%`, `/api/${key}`, `/api/boards/${key}`, `/img/${key}.png`,
        `/api/project?k=${key}`, `/api/events?k=${key}x`, `/img/a.png?k=${key}&x=%`,
      ];
      for (const path of paths) {
        for (const method of ['GET', 'PUT', 'POST']) {
          // With the token in the right place these are answered: with the read key, or with a stream that never ends.
          const headers: Record<string, string> = path.includes('?') ? {} : { authorization: `Bearer ${server.token}` };
          texts.push((await raw(server.origin, method, path, headers)).text, (await raw(server.origin, method, path, { host: key })).text);
        }
      }
      texts.push((await page.call('PUT', '/api/boards/do-choi', { format: 1, id: key.slice(0, 30), name: key })).text);
      texts.push((await page.call('PUT', '/api/boards/do-choi/items', Buffer.from(key))).text);
    }
    assert.ok(said.length > 50, 'refusals are logged');
    for (const text of [...said, ...texts]) assert.ok(!text.includes(server.token) && !text.includes(readKey), text);
  });

  test('a folder is opened only where the program that started the server can, and never one that could be a program', async (t) => {
    const plain = pageOf(await serve(t));
    assert.equal((await plain.project()).opens, false);
    assert.equal((await plain.call('POST', '/api/open', { path: 'asset-board/exports' })).status, 404);

    const opened: string[] = [];
    const server = await serve(t, undefined, { openFolder: (path) => opened.push(path) });
    const page = pageOf(server);
    await page.create('Đồ chơi');
    const exports = join(server.project, 'asset-board/exports');
    for (const folder of ['do-choi', 'evil.app/Contents']) mkdirSync(join(exports, folder), { recursive: true });
    assert.equal((await page.project()).opens, true);
    const status = async (path: unknown) => (await page.call('POST', '/api/open', { path })).status;
    const wrong = ['', '/', 'exports', 'asset-board/../asset-board', 'asset-board//', '/etc', 'asset-board/.lock', undefined, 5];
    for (const path of wrong) assert.equal(await status(path), 400, String(path));
    for (const path of ['exports/nha-bep', 'boards/do-choi/do-choi', 'boards/do-choi/do-choi.assetboard']) {
      assert.equal(await status(`asset-board/${path}`), 404, path);
    }
    const programs = ['exports/evil.app', 'exports/evil.app/Contents'];
    if (!NO_LINKS) {
      // Git brings links as well, and their names say nothing.
      symlinkSync(join(exports, 'evil.app'), join(exports, 'nha-bep'));
      symlinkSync(join(exports, 'do-choi'), join(exports, 'vuon'));
      symlinkSync(exports, join(server.project, 'asset-board/anh'));
      programs.push('exports/nha-bep', 'exports/nha-bep/Contents', 'exports/vuon', 'anh', 'anh/do-choi');
    }
    for (const path of programs) assert.equal(await status(`asset-board/${path}`), 403, path);
    assert.equal(opened.length, 0);
    const right = ['asset-board/exports/do-choi', 'asset-board'];
    for (const path of right) await page.ok('POST', '/api/open', { path });
    assert.deepEqual(opened, right.map((path) => join(realpathSync.native(server.project), path)));
  });

  test('a step towards a new version of the app needs the key of the page, is one of four words, and is not there for whoever cannot replace itself', async (t) => {
    const steps: string[] = [];
    const update: Update = { version: '0.5.0', system: 'mac', state: 'none', next: null, done: null, trouble: null, isByHand: false, isMoving: false, isFresh: false };
    const server = await serve(t, undefined, { updates: { state: () => update, step: (step) => { steps.push(step); }, listen: () => () => {} } });
    const readKey = createKeys(server.token).readKey;
    const status = async (step: unknown, of = pageOf(server)) => (await of.call('POST', '/api/update', { step })).status;
    for (const headers of [{}, { authorization: `Bearer ${readKey}` }, { authorization: 'Bearer x' }] as Record<string, string>[]) assert.equal((await raw(server.origin, 'POST', '/api/update', headers)).status, 401);
    for (const step of ['', 'Install', '/tmp/x.dmg', ['install'], null, undefined, 5]) assert.equal(await status(step), 400, String(step));
    assert.equal(steps.length, 0);
    // Another program has the project open: this window only shows, and the program can be replaced all the same.
    const second = await serve(t, server.project, { updates: { state: () => update, step: (step) => { steps.push(`second ${step}`); }, listen: () => () => {} } });
    for (const step of ['look', 'get', 'install', 'page']) assert.equal(await status(step), 200);
    assert.equal(await status('look', pageOf(second)), 200);
    assert.deepEqual(steps, ['look', 'get', 'install', 'page', 'second look']);
    assert.equal(await status('look', pageOf(await serve(t))), 404);
  });

  test('a folder that lives elsewhere is opened there, unless it is a program', { skip: NO_LINKS }, async (t) => {
    for (const [name, status] of [['kho chung', 200], ['evil.app', 403]] as const) {
      const [project, elsewhere] = [tempFolder(t), join(tempFolder(t), name)];
      mkdirSync(join(elsewhere, 'exports'), { recursive: true });
      symlinkSync(elsewhere, join(project, 'asset-board'));
      const opened: string[] = [];
      const page = pageOf(await serve(t, project, { openFolder: (path) => opened.push(path) }));
      for (const path of ['asset-board', 'asset-board/exports']) {
        assert.equal((await page.call('POST', '/api/open', { path })).status, status, `${name} ${path}`);
      }
      assert.equal(opened.length, status === 200 ? 2 : 0);
    }
  });
});
