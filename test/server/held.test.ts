/** Files that nobody can open for a while, a library that a hand has copied, and a folder that is being filled: what the pages hear of it. One server, for the reason in outside.test.ts. */
import assert from 'node:assert/strict';
import { chmodSync, cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { newStyle } from '../../src/core/board.ts';
import { newLibrary } from '../../src/core/library.ts';
import { item, listen, pageOf, png, serve, sleep, until, variant } from './help.ts';
import { open } from './window.ts';

/** Longer than the look that finds what fs.watch missed. */
const PATIENCE = 13_000;
const BASE = `kho-${'1'.repeat(20)}.png`;

async function project(t: Parameters<typeof serve>[0]) {
  const server = await serve(t);
  const page = pageOf(server);
  await page.ok('PUT', '/api/styles/mem', newStyle('mem', 'Mềm'));
  const { slug, board } = await page.create('Đồ chơi', 'mem');
  await page.ok('PUT', `/api/styles/mem/refs/${BASE}`, png());
  await page.ok('PUT', '/api/styles/mem/library', { ...newLibrary('mem'), base: { [board.id]: BASE }, pictures: [{ file: BASE, name: 'cô gái', words: '', isBase: true }] });
  return { server, page, slug, at: (...parts: string[]) => join(server.project, 'asset-board/styles', ...parts) };
}
const FRESH = { kind: 'new' as const, text: 'áo đỏ' };

test('while the library is held nothing new is drawn without its base, and once it is free everything goes on by itself', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
  const { server, slug, at } = await project(t);
  const { store } = await open(t, server);
  await store.openBoard(slug);
  const plan = () => store.planRequest(FRESH);
  assert.deepEqual([plan().base, plan().problem], [BASE, null]);
  const file = at('mem/library.json');
  chmodSync(file, 0);
  await pageOf(server, 'other').ok('PUT', `/api/boards/${slug}/items`, [item('Gấu', { id: 'gau' })]);
  await until(() => plan().problem, PATIENCE);
  assert.match(plan().problem!, /^Chưa đọc được kho ảnh mẫu/);
  assert.match(store.get().open!.problems.join(), /^Kho ảnh mẫu “mem” chưa mở được \(asset-board\/styles\/mem\/library\.json\)\. Không mở được file/);
  assert.equal(plan().base, BASE, 'the page goes on knowing it');
  await assert.rejects(store.makeRequest(FRESH), /^ApiError: Chưa đọc được kho ảnh mẫu/);
  // Once all of that is told nobody hears again and again that it is still held.
  await sleep(1500);
  const { all } = await listen(t, server, 'listener');
  await sleep(PATIENCE);
  assert.equal(all.filter(({ type }) => type === 'changed').length, 0);
  chmodSync(file, 0o644);
  await until(() => !plan().problem && !store.get().open!.problems.length, PATIENCE);
  assert.equal(plan().base, BASE);
});

test('a style that was copied by hand has its library as well, and what is added to it is saved', async (t) => {
  const { server, at } = await project(t);
  cpSync(at('mem'), at('mem-2'), { recursive: true });
  writeFileSync(at('mem-2/style.json'), readFileSync(at('mem-2/style.json'), 'utf8').replace('"mem"', '"mem-2"'));
  const { store, texts } = await open(t, server);
  assert.deepEqual(store.get().project!.libraries.map(({ id, pictures }) => [id, pictures.length]), [['mem', 1], ['mem-2', 1]]);
  await store.addSamples('mem-2', [{ file: new File(['x'], 'a.png'), name: 'mũ' }]);
  await store.flush();
  const { id, pictures } = JSON.parse(readFileSync(at('mem-2/library.json'), 'utf8'));
  assert.deepEqual([id, pictures.length, texts().filter((text) => /chưa lưu/i.test(text))], ['mem-2', 2, []]);
});

test('while pictures come one after the other a page still hears soon of what somebody else changes', async (t) => {
  const { server, page, slug } = await project(t);
  const items = Array.from({ length: 40 }, (_, n) => item(`Món ${n}`, { id: `i${n}`, variants: [variant(`v${n}`)] }));
  await page.ok('PUT', `/api/boards/${slug}/items`, items);
  await page.ok('PUT', `/api/boards/${slug}/images/v0.png`, png());
  const other = pageOf(server, 'page-2');
  await other.load(slug);
  await sleep(900);
  const { all } = await listen(t, server);
  let n = 1;
  const timer = setInterval(() => { if (n < items.length) writeFileSync(join(server.project, 'asset-board/boards', slug, 'images', `v${n++}.png`), png()); }, 150);
  t.after(() => clearInterval(timer));
  await sleep(500);
  await other.ok('PUT', `/api/boards/${slug}/items`, [{ ...items[0]!, name: 'khác' }]);
  // Two such pictures every 300 ms would put it off until all of them are here, in six seconds.
  await until(() => all.some(({ type }) => type === 'changed'), 3500);
  assert.ok(n < items.length, `it came while they were still coming: ${n}`);
});
