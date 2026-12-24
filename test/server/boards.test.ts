/** What makes a folder a board, and what is on it: its rows, its requests, and whose they are. */
import assert from 'node:assert/strict';
import { cpSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test } from 'node:test';
import { writeJson } from '../../src/core/files.ts';
import { item, pageOf, png, request, serve, torn } from './help.ts';

suite('boards', { concurrency: true }, () => {
  test('rows stand by their rank, requests in the order they were made', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    const ranks = { c: 'n2', a: 'n1i', d: 'n0', b: 'n1i' };
    await page.ok('PUT', '/api/boards/do-choi/items', Object.entries(ranks).map(([id, rank]) => item(id, { id, rank })));
    const ids = async () => (await page.load('do-choi')).items.map(({ id }) => id);
    assert.deepEqual(await ids(), ['d', 'a', 'b', 'c'], 'the id decides between two of the same rank');
    // Git brings the row of somebody else and a new place for another one.
    const items = join(project, 'asset-board/boards/do-choi/items');
    writeFileSync(join(items, 'e.json'), writeJson(item('e', { id: 'e', rank: 'n01' })));
    writeFileSync(join(items, 'd.json'), writeJson(item('d', { id: 'd', rank: 'n3' })));
    assert.deepEqual(await ids(), ['e', 'a', 'b', 'c', 'd']);

    // Two people made the second one, and there can be more than 999.
    const later = '2026-12-24T09:00:00.000Z';
    for (const id of ['R1000', 'R002aaaa', 'R999kqvm', 'R002zzzz']) {
      const made = request(id, ['a'], id === 'R002aaaa' ? { createdAt: later } : {});
      await page.ok('PUT', `/api/boards/do-choi/requests/${id}`, { request: made, text: '' });
    }
    assert.deepEqual((await page.load('do-choi')).requests.map(({ id }) => id), ['R002zzzz', 'R002aaaa', 'R999kqvm', 'R1000']);
  });

  test('a request without its text was made on another machine', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    await page.ok('PUT', '/api/boards/do-choi/requests/R001aaaa', { request: request('R001aaaa', ['a']), text: 'vẽ đi' });
    writeFileSync(join(project, 'asset-board/boards/do-choi/requests/R001zzzz.json'), writeJson(request('R001zzzz', ['a'])));
    const { requests, elsewhere } = await page.load('do-choi');
    assert.deepEqual([requests.map(({ id }) => id), elsewhere], [['R001aaaa', 'R001zzzz'], ['R001zzzz']]);
    // Asked for here as well, it is one of this machine.
    await page.ok('PUT', '/api/boards/do-choi/requests/R001zzzz', { request: request('R001zzzz', ['a']), text: 'vẽ đi' });
    assert.deepEqual((await page.load('do-choi')).elsewhere, []);
  });

  test('a folder with a board file in it is a board, whatever both are called', async (t) => {
    const { project, ...server } = await serve(t);
    const page = pageOf(server);
    await page.create('Đồ chơi');
    await page.ok('PUT', '/api/boards/do-choi/items', [item('Gấu', { id: 'gau' })]);
    await page.ok('DELETE', '/api/boards/do-choi');
    const [boards, trash] = ['boards', 'trash'].map((name) => join(project, 'asset-board', name)) as [string, string];
    const deleted = readdirSync(trash)[0]!;
    // Taken back from the trash, copied in Finder, called by the board's new name.
    renameSync(join(trash, deleted), join(boards, deleted));
    for (const name of ['do-choi copy', 'Đồ chơi gỗ']) cpSync(join(boards, deleted), join(boards, name), { recursive: true });
    const folders = [deleted, 'do-choi copy', 'Đồ chơi gỗ'];
    const slugs = async () => (await page.project()).boards.map(({ slug, items }) => [slug, items]);
    assert.deepEqual((await slugs()).sort(), folders.map((name) => [name, 1]).sort());
    for (const [n, name] of folders.entries()) {
      const at = `/api/boards/${encodeURIComponent(name)}`;
      const { board, items, problems } = await page.load(encodeURIComponent(name));
      assert.deepEqual([items.length, problems], [1, []]);
      await page.ok('PUT', at, { ...board, name: `Board ${n}` });
      await page.ok('PUT', `${at}/images/a.png`, png());
      assert.deepEqual(readdirSync(join(boards, name)).sort(), ['do-choi.assetboard', 'images', 'items'], 'its file keeps its name');
      assert.equal((await page.load(encodeURIComponent(name))).board.name, `Board ${n}`);
    }

    // Of two files the one that is called like the folder counts, and the person hears of the other.
    const folder = join(boards, 'do-choi copy');
    renameSync(join(folder, 'do-choi.assetboard'), join(folder, 'do-choi copy.assetboard'));
    writeFileSync(join(folder, 'ban-cu.assetboard'), torn('Bản thừa'));
    const { board, problems } = await page.load('do-choi%20copy');
    assert.equal(board.name, 'Board 1');
    assert.match(problems.join('\n'), /^Thư mục asset-board\/boards\/do-choi copy có 2 file board\. /);
    assert.match(problems.join('\n'), /Đang dùng do-choi copy\.assetboard, không dùng ban-cu\.assetboard\./);
    for (const name of ['ban-cu.assetboard', 'do-choi copy.assetboard']) rmSync(join(folder, name));
    assert.equal((await slugs()).length, 2, 'without any it is no board');
  });

  test('two boards may have one name', async (t) => {
    const page = pageOf(await serve(t));
    const made = await Promise.all(['Đồ chơi', 'Đồ Chơi!', 'do choi', '???', 'CON'].map((name) => page.create(name)));
    assert.deepEqual(made.map(({ slug }) => slug), ['do-choi', 'do-choi-2', 'do-choi-3', 'khong-ten', 'con-2']);
    assert.equal((await page.call('POST', '/api/boards', { name: 'Bếp', styleId: 'khong-co' })).status, 404);
  });
});
