/** Boards that Git brings or takes away: every page is told to read the project again, which is what an empty slug says. */
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { newBoard } from '../../src/core/board.ts';
import { writeJson } from '../../src/core/files.ts';
import { item, listen, pageOf, serve, sleep, tempFolder, until } from './help.ts';

test('every page hears of a board that comes or goes, once', async (t) => {
  /** What a colleague has. The board file need not be called like its folder. */
  const theirs = join(tempFolder(t), 'asset-board/boards');
  for (const [slug, file] of [['bep', 'bep.assetboard'], ['vuon', 'san.assetboard']] as const) {
    mkdirSync(join(theirs, slug, 'items'), { recursive: true });
    writeFileSync(join(theirs, slug, file), writeJson(newBoard(slug, null)));
    writeFileSync(join(theirs, slug, 'items/gau.json'), writeJson(item('Gấu', { id: 'gau' })));
  }
  const { project, ...server } = await serve(t);
  const page = pageOf(server);
  const pages = [await listen(t, server, 'page-1'), await listen(t, server, 'page-2')];
  const ours = join(project, 'asset-board/boards');
  const pull = (slug: string) => cpSync(join(theirs, slug), join(ours, slug), { recursive: true });
  const heard = (slug = '') => pages.map(({ all }) => all.filter((event) => event.type === 'changed' && event.slug === slug).length);
  const expect = async (count: number, slugs: string[]) => {
    await until(() => heard().every((times) => times >= count));
    assert.deepEqual((await page.project()).boards.map(({ slug }) => slug), slugs);
  };

  assert.deepEqual((await page.project()).boards, []);
  mkdirSync(ours, { recursive: true });
  pull('bep');
  await expect(1, ['bep']);
  pull('vuon');
  await expect(2, ['bep', 'vuon']);
  rmSync(join(ours, 'bep'), { recursive: true });
  await expect(3, ['vuon']);
  // A change in a board that a page has read is told by its name. A board that the server makes itself is no such news.
  await page.load('vuon');
  const before = heard('vuon');
  await page.create('Kho');
  writeFileSync(join(ours, 'vuon/san.assetboard'), writeJson(newBoard('Vườn', null)));
  await until(() => heard('vuon').every((times, n) => times === before[n]! + 1));
  await sleep(450);
  assert.deepEqual(heard(), [3, 3]);
});
