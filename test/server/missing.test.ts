/** Which pictures a board lacks: told with the board, and to every page as soon as one goes or comes. One server, for the reason in outside.test.ts. */
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pictureId } from '../../src/core/request.ts';
import { item, listen, NOW, pageOf, png, request, serve, sleep, until, variant } from './help.ts';

/** Longer than the look that finds what fs.watch missed. */
const PATIENCE = 13_000;
const SHOT = { ...request('R001abcd', ['gau', 'voi']).shots[0]!, state: 'done' as const };
const idOf = (cell: number) => pictureId({ createdAt: NOW }, SHOT, cell);
/** Of the file in the inbox. The clock of a disk knows parts of a ms. */
const CAME = Date.parse(NOW) / 1000 + 0.4567;

test('a board tells which of its pictures are not there, and what is left of them', async (t) => {
  const { project, ...server } = await serve(t);
  const page = pageOf(server);
  const { slug } = await page.create('Đồ chơi');
  const [api, home] = [`/api/boards/${slug}`, join(project, 'asset-board/boards', slug)];
  const missing = async () => (await page.load(slug)).missing;
  const [bear, elephant] = [variant(idOf(0), { requestId: 'R001abcd' }), variant(idOf(1), { requestId: 'R001abcd' })];
  await page.ok('PUT', `${api}/items`, [item('Gấu', { id: 'gau', variants: [bear, variant('mang-vao', { requestId: null })] }), item('Voi', { id: 'voi', variants: [elephant] })]);
  await page.ok('PUT', `${api}/requests/R001abcd`, { request: request('R001abcd', ['gau', 'voi'], { shots: [SHOT] }), text: 'để đọc' });
  const files = [bear.file, elephant.file, 'mang-vao.png'].sort();
  assert.equal(existsSync(join(home, 'images')), false);
  assert.deepEqual(await missing(), files.map((file) => ({ file, hasSmall: false, original: null })), 'there is no folder for them yet');

  for (const file of files) for (const folder of ['images', 'thumbs']) await page.ok('PUT', `${api}/${folder}/${file}`, png());
  assert.deepEqual(await missing(), []);

  // What was drawn goes to the trash the way the page sends it there, and a broken one of the same name was there before.
  const name = SHOT.file;
  const lay = (value: number, seconds: number) => { mkdirSync(join(home, 'inbox'), { recursive: true }); writeFileSync(join(home, 'inbox', name), png(4, 4, value)); utimesSync(join(home, 'inbox', name), seconds, seconds); };
  for (const [value, seconds] of [[10, CAME - 60], [20, CAME], [30, CAME + 60]] as const) { lay(value, seconds); await page.ok('DELETE', `${api}/inbox/${name}`); }
  const trashed = readdirSync(join(project, 'asset-board/trash'));
  assert.equal(trashed.length, 3);
  rmSync(join(home, 'images', bear.file));
  rmSync(join(home, 'images', 'mang-vao.png'));
  rmSync(join(home, 'thumbs', 'mang-vao.png'));
  const [lost, own] = await missing();
  assert.deepEqual([lost!.file, lost!.hasSmall, own], [bear.file, true, { file: 'mang-vao.png', hasSmall: false, original: null }]);
  const { readKey } = await page.project();
  const answer = await fetch(`${server.origin}/img/trash/${lost!.original}?k=${readKey}`);
  assert.deepEqual([answer.status, Buffer.from(await answer.arrayBuffer()).equals(png(4, 4, 20))], [200, true], 'the page can read it, and it is the right one of the three');

  // The names on a Mac and on Windows do not tell capitals apart, nor two ways to write one letter.
  renameSync(join(home, 'images', elephant.file), join(home, 'images', elephant.file.toUpperCase()));
  assert.deepEqual((await missing()).map(({ file }) => file), [bear.file, 'mang-vao.png'].sort());

  if (process.platform !== 'win32' && process.getuid?.() !== 0) {
    chmodSync(join(home, 'images'), 0);
    try { assert.deepEqual(await missing(), [], 'a folder that cannot be listed: nobody can say, and the board opens'); } finally { chmodSync(join(home, 'images'), 0o755); }
  }

  // An outlined part is missing only where its request was made.
  const area = request('R002abcd', ['gau'], { shots: [{ ...SHOT, file: 'R002abcd-s01.png', items: ['gau'], columns: 1, state: 'waiting', from: bear.id, wish: 'nơ đỏ', area: 'vung-x.png' }] });
  await page.ok('PUT', `${api}/requests/R002abcd`, { request: area, text: 'để đọc' });
  assert.deepEqual((await missing()).map(({ file }) => file).filter((file) => file.startsWith('vung')), ['vung-x-trong.png', 'vung-x.png']);
  rmSync(join(home, 'requests/R002abcd.md'));
  assert.deepEqual((await missing()).filter(({ file }) => file.startsWith('vung')), []);
});

test('every page hears once when a picture goes or comes back, and nothing of one that nobody names', async (t) => {
  const { project, ...server } = await serve(t);
  const page = pageOf(server);
  const { slug } = await page.create('Đồ chơi');
  const [api, home] = [`/api/boards/${slug}`, join(project, 'asset-board/boards', slug)];
  for (const name of ['a', 'b']) for (const folder of ['images', 'thumbs']) await page.ok('PUT', `${api}/${folder}/${name}.png`, png());
  await page.ok('PUT', `${api}/items`, [item('Gấu', { id: 'gau', variants: [variant('a'), variant('b')] })]);
  await page.load(slug);
  await pageOf(server, 'page-2').load(slug);
  await sleep(700);
  const pages = [await listen(t, server, 'page-1'), await listen(t, server, 'page-2')];
  const heard = () => pages.map(({ all }) => all.filter((event) => event.type === 'changed' && event.slug === slug).length);
  const lost = async () => (await page.load(slug)).missing.map(({ file }) => file);
  const isHeard = async (what: string, change: () => unknown, now: string[]) => {
    const before = heard();
    await change();
    await until(() => heard().every((count, n) => count > before[n]!), PATIENCE).catch(() => assert.fail(`nobody heard: ${what}`));
    assert.deepEqual(await lost(), now, what);
    await pageOf(server, 'page-2').load(slug);
    await sleep(700);
    assert.deepEqual(heard(), before.map((count) => count + 1), `${what} is told once`);
  };
  const at = join(home, 'images/a.png');
  await isHeard('a picture that an item names goes', () => rmSync(at), ['a.png']);
  await isHeard('it comes back the way Git writes it', () => { writeFileSync(join(home, 'images/.tmp-git'), png()); renameSync(join(home, 'images/.tmp-git'), at); }, []);
  await isHeard('it goes together with what the item says', () => {
    rmSync(at);
    writeFileSync(join(home, 'items/gau.json'), JSON.stringify(item('Gấu nâu', { id: 'gau', variants: [variant('a'), variant('b')] })));
  }, ['a.png']);
  await isHeard('one page puts it back', () => page.ok('PUT', `${api}/images/a.png`, png()), []);
  await isHeard('the whole folder is away', () => renameSync(join(home, 'images'), join(home, 'cat-di')), ['a.png', 'b.png']);
  await isHeard('and back', () => renameSync(join(home, 'cat-di'), join(home, 'images')), []);

  const before = heard();
  writeFileSync(join(home, 'images/la.png'), png());
  await page.ok('PUT', `${api}/images/moi.png`, png());
  await page.ok('PUT', `${api}/items`, [item('Gấu nâu', { id: 'gau', variants: [variant('a'), variant('b'), variant('moi')] })]);
  await sleep(700);
  assert.deepEqual(heard(), [before[0], before[1]! + 1], 'the page that adds a picture hears nothing of itself, the other one hears of the item');
  const last = heard();
  renameSync(home, `${home}-cu`);
  await until(() => heard().every((count, n) => count > last[n]!), PATIENCE);
  assert.deepEqual((await page.project()).boards.map((one) => one.slug), [`${slug}-cu`], 'it is gone, and not a board that lacks its pictures');
});

test('one page reads the board before the server has looked: the others hear of the file that went all the same', async (t) => {
  const server = await serve(t);
  const page = pageOf(server);
  const { slug } = await page.create('Đồ chơi');
  await page.ok('PUT', `/api/boards/${slug}/images/a.png`, png());
  await page.ok('PUT', `/api/boards/${slug}/items`, [item('Gấu', { id: 'gau', variants: [variant('a')] })]);
  await page.load(slug);
  await pageOf(server, 'page-2').load(slug);
  await sleep(700);
  const { all } = await listen(t, server, 'page-2');
  rmSync(join(server.project, 'asset-board/boards', slug, 'images/a.png'));
  assert.equal((await page.load(slug)).missing.length, 1);
  await until(() => all.some(({ type }) => type === 'changed'), PATIENCE);
});
