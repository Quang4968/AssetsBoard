/** Nothing outside `asset-board/` can be reached, and nothing inside that is not meant to be. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test } from 'node:test';
import { newBoard } from '../../src/core/board.ts';
import { writeJson } from '../../src/core/files.ts';
import { createDisk } from '../../src/server/disk.ts';
import { isInboxName } from '../../src/server/inbox.ts';
import { item, NO_LINKS, pageOf, png, raw, serve, tempFolder, tree } from './help.ts';

const SECRET = Buffer.concat([png(), Buffer.from('SECRET')]);
/** Ways to write "one folder up", names no file may have, and broken signs. */
const STEPS = [
  '..', '%2e%2e', '%2E%2E', '.%2e', '%2e', '.', '', '..%2f..', '..%5c..', '%2fetc', 'C:', 'C%3a%5cx', '%E2%80%A5%2f', '%c0%ae%c0%ae', '%', '%zz', 'a%00b',
  '.lock', '%2egitignore', 'con', 'aux.png', 'x.', 'x%20',
];

suite('paths', { concurrency: true }, () => {
  test('no address leads out of asset-board/', async (t) => {
    const [project, outside] = [tempFolder(t), tempFolder(t)];
    for (const folder of [project, outside]) {
      writeFileSync(join(folder, 'secret.png'), SECRET);
      writeFileSync(join(folder, 'secret.json'), '"SECRET"');
    }
    const server = await serve(t, project);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    const { readKey } = await page.project();
    const before = tree(project);
    const paths = STEPS.flatMap((step) => [
      `/img/${step}?k=${readKey}`, `/img/${step}/secret.png?k=${readKey}`,
      `/img/boards/do-choi/images/${step}/${step}/${step}/${step}/secret.png?k=${readKey}`,
      ...['', '/items', '/inbox/a.png', '/images/a.png'].map((rest) => `/api/boards/${step}${rest}`),
      ...['inbox', 'images', 'exports'].map((folder) => `/api/boards/do-choi/${folder}/${step}`),
      `/api/styles/${step}`, `/api/styles/${step}/refs/a.png`, `/${step}/secret.json`,
    ]);
    // A home folder with Vietnamese letters or blanks in its name is no address as it is.
    const whole = encodeURI(join(outside, 'secret.png'));
    paths.push('http://127.0.0.1/api/project', `//${new URL(server.origin).host}/secret.json`);
    paths.push(`${whole}?k=${readKey}`, `/img${whole}?k=${readKey}`, `/img/${whole}?k=${readKey}`);
    for (const path of paths) {
      for (const method of ['GET', 'PUT', 'DELETE']) {
        const answer = await raw(server.origin, method, path, { authorization: `Bearer ${server.token}`, 'content-length': '0' });
        assert.ok(answer.status >= 400 && answer.status < 500, `${method} ${path} ${answer.status} ${answer.text}`);
        assert.doesNotMatch(answer.text, /SECRET/, `${method} ${path}`);
      }
    }
    assert.deepEqual(tree(project), before);
    assert.deepEqual(tree(outside), ['secret.json', 'secret.png']);
  });

  test('the disk checks names once more by itself', async (t) => {
    const project = tempFolder(t);
    writeFileSync(join(project, 'secret.json'), '"SECRET"');
    const disk = createDisk(project, () => {});
    await disk.open();
    for (const parts of [['..', 'secret.json'], ['../secret.json'], ['boards', '..', '..', 'secret.json'], ['.lock'], [''], ['a/b'], ['a\\b'], ['a:b']]) {
      for (const act of [disk.find(parts), disk.read(parts, 100), disk.list(...parts), disk.write(parts, 'x'), disk.trash(parts), disk.folder(parts)]) {
        await assert.rejects(act, { status: 400 }, parts.join('/'));
      }
    }
    assert.deepEqual(tree(project), ['asset-board/', 'secret.json']);
    const right = ['R001-s01.png', 'R001kqvm_s1 (1).png', 'R001kqvm-s01.png.png', 'a.JPG', 'a.jpeg', 'a.webp', 'a.error.txt'];
    const wrong = ['.hidden.png', '.ikame-images.json', '../a.png', 'a.png.tmp', 'a.gif', '.error.txt', 'con.png'];
    assert.deepEqual([...wrong, ...right].filter(isInboxName), right);
  });

  test('no link leads out of asset-board/ either', { skip: NO_LINKS }, async (t) => {
    const [project, outside] = [tempFolder(t), tempFolder(t)];
    writeFileSync(join(outside, 'secret.png'), SECRET);
    mkdirSync(join(outside, 'board'));
    writeFileSync(join(outside, 'board/linked.assetboard'), '{"format":1,"id":"SECRET","name":"SECRET"}');
    const page = pageOf(await serve(t, project));
    await page.create('Đồ chơi');
    const home = join(project, 'asset-board');
    mkdirSync(join(home, 'boards/do-choi/inbox'));
    for (const folder of ['boards/do-choi/items', 'boards/do-choi/images', 'exports']) symlinkSync(outside, join(home, folder));
    symlinkSync(join(outside, 'board'), join(home, 'boards/linked'));
    symlinkSync(join(outside, 'secret.png'), join(home, 'boards/do-choi/inbox/R001-s01.png'));
    const { readKey, boards } = await page.project();
    assert.deepEqual(boards.map(({ slug }) => slug), ['do-choi']);
    const before = tree(outside);

    for (const [method, path, body] of [
      ['GET', `/img/boards/do-choi/images/secret.png?k=${readKey}`], ['GET', `/img/boards/do-choi/inbox/R001-s01.png?k=${readKey}`],
      ['GET', '/api/boards/linked'], ['GET', '/api/boards/do-choi/inbox/R001-s01.png'], ['DELETE', '/api/boards/linked'],
      ['PUT', '/api/boards/do-choi/items', [item('Gấu')]], ['PUT', '/api/boards/do-choi/images/a.png', png()],
      ['PUT', '/api/boards/do-choi/exports/a.png', png()], ['PUT', '/api/boards/linked/images/a.png', png()],
    ] as const) {
      const answer = await page.call(method, path, body);
      assert.equal(answer.status, 403, `${method} ${path} ${answer.text}`);
      assert.doesNotMatch(answer.text, /SECRET/);
    }
    assert.deepEqual((await page.call('GET', '/api/boards/do-choi/inbox')).json, []);
    // Deleting moves the link itself, never what it points to.
    await page.ok('DELETE', '/api/boards/do-choi/inbox/R001-s01.png');
    assert.deepEqual(readdirSync(join(home, 'boards/do-choi/inbox')), []);
    assert.deepEqual(tree(outside), before);
  });

  test('a link that stays inside is as good as what it leads to', { skip: NO_LINKS }, async (t) => {
    const [project, elsewhere] = [tempFolder(t), tempFolder(t)];
    // The folder itself may be a link, too: then the real one behind it counts.
    symlinkSync(elsewhere, join(project, 'asset-board'));
    const page = pageOf(await serve(t, project));
    await page.create('Nhà bếp');
    assert.ok(tree(elsewhere).includes('boards/nha-bep/nha-bep.assetboard'));
    mkdirSync(join(elsewhere, 'kho'));
    writeFileSync(join(elsewhere, 'kho/noi.assetboard'), writeJson(newBoard('Nối', null)));
    symlinkSync(join(elsewhere, 'kho'), join(elsewhere, 'boards/noi'));
    assert.deepEqual((await page.project()).boards.map(({ slug }) => slug), ['nha-bep', 'noi']);
    assert.equal((await page.load('noi')).board.name, 'Nối');
  });

  test('a body has to be what it says, and not too big', async (t) => {
    const page = pageOf(await serve(t));
    await page.create('Đồ chơi');
    const jpeg = Buffer.from('ffd8ffe000104a464946ffd9', 'hex');
    for (const path of ['boards/do-choi/images/a.png', 'boards/do-choi/thumbs/a.png', 'boards/do-choi/exports/a.png', 'styles/mem/refs/a.png']) {
      for (const body of [jpeg, Buffer.from('<svg onload=alert(1)>'), Buffer.alloc(0)]) {
        assert.equal((await page.call('PUT', `/api/${path}`, body)).status, 415, path);
      }
      assert.equal((await page.call('PUT', `/api/${path.replace('.png', '.html')}`, png())).status, 415);
      const big = await page.call('PUT', `/api/${path}`, Buffer.concat([png(), Buffer.alloc(40 * 1024 * 1024)]));
      assert.equal(big.status, 413);
      assert.match(big.json.error, /40 MB/);
    }
    const items = (size: number) => page.call('PUT', '/api/boards/do-choi/items', Buffer.from(JSON.stringify([item('x'.repeat(size))])));
    assert.equal((await items(4.9 * 1024 * 1024)).status, 200);
    const big = await items(5 * 1024 * 1024);
    assert.equal(big.status, 413);
    assert.match(big.json.error, /5 MB/);
    for (const body of ['{', '', '{}', 'null']) assert.equal((await page.call('PUT', '/api/boards/do-choi/items', Buffer.from(body))).status, 400, body);
  });

  test('the image tool\'s hidden file is never listed, opened or served', async (t) => {
    const server = await serve(t);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    const inbox = join(server.project, 'asset-board/boards/do-choi/inbox');
    mkdirSync(inbox);
    for (const name of ['.ikame-images.json', 'ikame-images.json', 'R001-s01.png.tmp', 'notes.txt']) writeFileSync(join(inbox, name), 'SECRET');
    writeFileSync(join(inbox, '.hidden.png'), SECRET);
    writeFileSync(join(inbox, 'text.png'), 'SECRET, and no picture at all');
    const { readKey } = await page.project();
    assert.deepEqual((await page.call('GET', '/api/boards/do-choi/inbox')).json, []);
    const refused = async (method: string, path: string) => {
      const answer = await page.call(method, path);
      assert.ok(answer.status >= 400 && answer.status < 500, `${method} ${path} ${answer.status}`);
      assert.doesNotMatch(answer.text, /SECRET/);
    };
    for (const name of ['.ikame-images.json', '%2eikame-images.json', '.hidden.png', 'ikame-images.json', 'R001-s01.png.tmp', 'notes.txt', 'text.png']) {
      await refused('GET', `/img/boards/do-choi/inbox/${name}?k=${readKey}`);
      await refused('GET', `/api/boards/do-choi/inbox/${name}`);
      // What calls itself a picture may be thrown away, everything else stays where it is.
      if (name !== 'text.png') await refused('DELETE', `/api/boards/do-choi/inbox/${name}`);
    }
    assert.equal(readFileSync(join(inbox, '.ikame-images.json'), 'utf8'), 'SECRET');
  });
});
