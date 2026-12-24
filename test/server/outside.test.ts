/**
 * What Git or a hand in the folder does is news for every page. One server and one step after the other: on a Mac all
 * watchers of a process share one stream, and a server that starts or stops makes the others miss something.
 */
import assert from 'node:assert/strict';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { newStyle } from '../../src/core/board.ts';
import { writeJson } from '../../src/core/files.ts';
import { item, layout, listen, pageOf, png, request, serve, sleep, until } from './help.ts';

/** Longer than the look that finds what fs.watch missed. */
const PATIENCE = 13_000;

test('every page hears what happens outside', async (t) => {
  const { project, ...server } = await serve(t);
  const page = pageOf(server);
  const style = newStyle('mem', 'Mềm');
  await page.ok('PUT', '/api/styles/mem', style);
  const { board } = await page.create('Đồ chơi', 'mem');
  await page.ok('PUT', '/api/boards/do-choi/items', [item('Gấu', { id: 'gau' }), item('Xe', { id: 'xe' })]);
  await page.ok('PUT', '/api/boards/do-choi/requests/R001', { request: request('R001', ['gau']), text: '' });
  // Until nothing of this is news any more.
  await sleep(600);
  const pages = [await listen(t, server, 'page-1'), await listen(t, server, 'page-2')];

  const home = join(project, 'asset-board/boards/do-choi');
  const write = (path: string, text: string) => writeFileSync(join(home, path), text);
  const heard = () => pages.map(({ all }) => all.filter((event) => event.type === 'changed' && event.slug === 'do-choi').length);
  const steps: Record<string, () => unknown> = {
    'an item edited': () => write('items/gau.json', writeJson(item('Gấu nâu', { id: 'gau' }))),
    'an item added the way Git does': () => {
      write('items/tmp_obj_1', writeJson(item('Mới', { id: 'moi' })));
      renameSync(join(home, 'items/tmp_obj_1'), join(home, 'items/moi.json'));
    },
    'an item removed': () => rmSync(join(home, 'items/xe.json')),
    'a request edited': () => write('requests/R001.json', writeJson(request('R001', ['moi']))),
    'a layout that is there for the first time': () => write('layout.json', writeJson(layout(board, { v1: [0, 0] }))),
    'pictures moved': () => write('layout.json', writeJson(layout(board, { v1: [700, 0] }))),
    'many files, one after the other': () => { for (let n = 0; n < 50; n++) write(`items/m${n}.json`, writeJson(item(`Món ${n}`, { id: `m${n}` }))); },
    'the style of the board': () => writeFileSync(join(project, 'asset-board/styles/mem/style.json'), writeJson({ ...style, rules: 'warm light' })),
    'something right after a page wrote the same file': async () => {
      await page.load('do-choi');
      await page.ok('PUT', '/api/boards/do-choi/items', [item('Gấu', { id: 'gau' })]);
      write('items/gau.json', writeJson(item('Gấu của người khác', { id: 'gau' })));
    },
  };
  const isHeard = async (what: string, change: () => unknown) => {
    const before = heard();
    await change();
    await until(() => heard().every((count, n) => count > before[n]!), PATIENCE).catch(() => assert.fail(`nobody heard: ${what}`));
    assert.deepEqual(heard(), before.map((count) => count + 1), `${what} is told once`);
  };
  for (const [what, change] of Object.entries(steps)) await isHeard(what, change);

  // Pictures, drafts and texts for the agent are not what a page shows.
  const before = heard();
  mkdirSync(join(home, 'images'));
  writeFileSync(join(home, 'images/a.png'), png());
  write('items/.nhap.json', '{}');
  write('requests/R001.md', 'khác');
  await sleep(600);
  assert.deepEqual(heard(), before);
  await isHeard('the board folder moved away', () => renameSync(home, `${home}-cu`));
});
