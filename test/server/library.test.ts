/** The library of a style on the disk: saving it, what of it is not there, and what the pages hear when Git or a page brings pictures. */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { newStyle } from '../../src/core/board.ts';
import { writeJson } from '../../src/core/files.ts';
import { newLibrary } from '../../src/core/library.ts';
import type { Library, Request, Sample } from '../../src/shared/types.ts';
import { asked, codex, conflict, item, listen, pageOf, png, serve, sleep, until, variant } from './help.ts';
import { open } from './window.ts';

const PATIENCE = 13_000;
const fileOf = (n: number) => `kho-${String(n).padStart(20, '0')}.png`;
const sample = (n: number, more: Partial<Sample> = {}): Sample => ({ file: fileOf(n), name: `món ${n}`, words: '', ...more });
const lib = (...pictures: Sample[]): Library => ({ ...newLibrary('mem'), pictures });

/** A project with one style and a board that uses it. */
async function project(t: TestContext, options = {}) {
  const server = await serve(t, undefined, options);
  const page = pageOf(server);
  await page.ok('PUT', '/api/styles/mem', newStyle('mem', 'Mềm'));
  const { board, slug } = await page.create('Đồ chơi', 'mem');
  const at = (...parts: string[]) => join(server.project, 'asset-board/styles/mem', ...parts);
  return { server, page, board, slug, at, put: (library: Library, by = page) => by.call('PUT', '/api/styles/mem/library', library), ref: (n: number, by = page) => by.ok('PUT', `/api/styles/mem/refs/${fileOf(n)}`, png()) };
}

test('it is saved beside its style, and one reading knows both', async (t) => {
  const m = await project(t);
  assert.deepEqual((await m.page.project()).libraries, []);
  await m.ref(1);
  assert.equal((await m.put(lib(sample(2), sample(1)))).status, 200);
  assert.equal(readFileSync(m.at('library.json'), 'utf8'), writeJson(lib(sample(1), sample(2))));
  const { styles, libraries, lost } = await m.page.project();
  assert.deepEqual([styles.length, libraries, lost], [1, [lib(sample(1), sample(2))], { mem: [fileOf(2)] }]);
  // Read in two goes, each would make the page forget the files of the other, and nothing could be saved any more.
  assert.equal((await m.put(lib(sample(1)))).status, 200);
  assert.equal((await m.page.call('PUT', '/api/styles/mem', { ...styles[0], refs: ['a.png'], rules: 'soft' })).status, 200);
  assert.deepEqual((await m.page.project()).lost, { mem: ['a.png'] });
});

test('a page that has not read what is there writes nothing over it, and there is no library without a style', async (t) => {
  const m = await project(t);
  assert.equal((await m.put(lib(sample(1)))).status, 200);
  const other = pageOf(m.server, 'page-2');
  assert.equal((await m.put(lib(sample(2)), other)).status, 412);
  await other.project();
  assert.equal((await m.put(lib(sample(1), sample(2)), other)).status, 200);
  assert.equal((await m.page.call('PUT', '/api/styles/khac/library', { ...lib(), id: 'khac' })).status, 404);
  assert.equal((await m.page.call('PUT', '/api/styles/mem/library', { ...lib(), id: 'khac' })).status, 400);
});

test('a file that cannot be read is named by its style, is never written over, and keeps nobody from the style', async (t) => {
  const m = await project(t);
  mkdirSync(m.at(), { recursive: true });
  writeFileSync(m.at('library.json'), `{ "format": 1,\n<<<<<<< a\n    { "file": "x.png", "name": "Tóc dài" }`);
  const { problems } = await m.page.load(m.slug);
  assert.deepEqual([problems.length, /^Kho ảnh mẫu “mem” chưa mở được \(asset-board\/styles\/mem\/library\.json\)\. File đang có xung đột Git/.test(problems[0]!)], [1, true], problems[0]);
  const { styles, libraries } = await m.page.project();
  assert.deepEqual([styles.length, libraries], [1, []]);
  assert.equal((await m.put(lib(sample(1)))).status, 409);
  writeFileSync(m.at('library.json'), JSON.stringify({ ...lib(), format: 2 }));
  assert.match((await m.put(lib(sample(1)))).json.error, /bản mới hơn/);
  assert.equal(JSON.parse(readFileSync(m.at('library.json'), 'utf8')).format, 2);
});

test('where Git has left the versions of two people both are joined, and the file is mended', async (t) => {
  const m = await project(t);
  const base = lib(sample(5));
  const text = conflict(t, writeJson(lib(sample(4, { words: 'mũ' }), sample(5))), writeJson(base), writeJson(lib(sample(4, { words: 'nón' }), sample(5), sample(6))));
  assert.match(text, /<{7}/);
  mkdirSync(m.at(), { recursive: true });
  writeFileSync(m.at('library.json'), text);
  const { libraries } = await m.page.project();
  assert.deepEqual(libraries[0]!.pictures.map(({ file, words }) => [file, words]), [[fileOf(4), 'mũ'], [fileOf(5), ''], [fileOf(6), '']]);
  assert.equal(readFileSync(m.at('library.json'), 'utf8'), writeJson(libraries[0]!));
});

test('Git writes the list first and the pictures later: the pages hear of both, and a page that adds pictures hears nothing of itself', async (t) => {
  const m = await project(t);
  await sleep(600);
  const [mine, theirs] = [await listen(t, m.server, 'page-1'), await listen(t, m.server, 'page-2')];
  const count = ({ all }: typeof mine) => all.filter(({ type }) => type === 'changed').length;
  for (let n = 1; n <= 12; n++) await m.ref(n);
  assert.equal((await m.put(lib(...Array.from({ length: 12 }, (_, n) => sample(n + 1))))).status, 200);
  await until(() => count(theirs) === 1);
  await sleep(700);
  assert.deepEqual([count(mine), count(theirs)], [0, 1]);
  const heard = async (what: string, change: () => void) => {
    const before = [count(mine), count(theirs)];
    change();
    await until(() => count(mine) > before[0]! && count(theirs) > before[1]!, PATIENCE).catch(() => assert.fail(`nobody heard: ${what}`));
  };
  await heard('the list', () => writeFileSync(m.at('library.json'), writeJson(lib(sample(1), sample(40)))));
  assert.deepEqual((await m.page.project()).lost, { mem: [fileOf(40)] });
  await heard('a picture that comes', () => writeFileSync(m.at('refs', fileOf(40)), png()));
  assert.deepEqual((await m.page.project()).lost, {});
  await heard('a picture that goes', () => rmSync(m.at('refs', fileOf(1))));
  assert.deepEqual((await m.page.project()).lost, { mem: [fileOf(1)] });
});

test('two windows make the library of one style at the same time: both have all of it, and nothing is saved without end', async (t) => {
  const m = await project(t);
  const [an, binh] = [await open(t, m.server), await open(t, m.server)];
  for (const { store } of [an, binh]) await store.openBoard(m.slug);
  const styleOf = (at: typeof an) => at.store.get().project!.libraries[0]?.pictures.length ?? 0;
  // Both windows share one stand-in for the pictures, so what they bring is told apart by its name on the page.
  const put = async (at: typeof an, n: number) => { await at.store.addSamples('mem', [{ file: new File(['x'], 'a.png'), name: `món ${n}` }]); };
  await Promise.all([put(an, 1), put(binh, 2)]);
  await until(() => styleOf(an) === 1 && styleOf(binh) === 1);
  an.store.describeSample('mem', fileOf(0), 'mũ');
  await an.store.flush();
  await until(() => binh.store.get().project!.libraries[0]!.pictures[0]!.words === 'mũ');
  assert.deepEqual([an.texts().filter((text) => /[Cc]hưa/.test(text) && !/chưa tới/.test(text)), binh.texts().filter((text) => /[Cc]hưa lưu/.test(text))], [[], []]);
});

test('ChatGPT gets the base, the pictures of the board and those of the library, in the order the prompt speaks of them, and one that is gone is left out the next time', async (t) => {
  const it = codex(t, {});
  const m = await project(t, { chatgpt: { isUsual: true, openAddress: () => {}, program: it.program } });
  const window = await open(t, m.server);
  const { store } = window;
  for (const n of [1, 2, 3]) await m.ref(n);
  await m.page.ok('PUT', `/api/boards/${m.slug}/images/v1.png`, png());
  await m.page.ok('PUT', `/api/boards/${m.slug}/items`, [item('Gấu bông', { id: 'gau', variants: [variant('v1')] })]);
  await m.page.project();
  assert.equal((await m.put({ ...lib(sample(1, { isBase: true }), sample(2, { name: 'ao_dai' }), sample(3, { name: 'kiem' })), base: { [m.board.id]: fileOf(1) } })).status, 200);
  await store.openBoard(m.slug);
  await until(() => store.get().project!.libraries.length === 1 && store.get().open!.items.length === 1);
  store.setBoard({ variants: 1 });
  await store.flush();
  const ask = { kind: 'new' as const, text: 'áo dài như @[v1]' };
  assert.deepEqual(store.planRequest(ask).samples!.map(({ file }) => file), [fileOf(2), fileOf(3)]);
  await store.lookAtPainter();
  await until(() => store.get().painter?.state === 'ready');
  const { who, pays } = store.get().painter!;
  // Between asking and drawing one of the examples goes away.
  const { request } = await store.makeRequest(ask);
  rmSync(m.at('refs', fileOf(3)));
  await store.paint([request], { who: who!, pays });
  const now = (): Request => store.get().open!.requests.find(({ id }) => id === request)!;
  await until(() => now().shots[0]!.state === 'failed', PATIENCE);
  assert.match(now().shots[0]!.reason!, /ảnh mẫu/);
  assert.equal(now().format, 4);
  await until(() => store.get().project!.lost.mem?.length === 1, PATIENCE);
  await store.resumeRequests([request]);
  await store.paint([request], { who: who!, pays });
  await until(() => now().shots[0]!.state === 'done', PATIENCE);
  const { params } = asked(it.path).findLast(({ method }) => method === 'turn/start')!;
  const text = params.input.find(({ type }: { type: string }) => type === 'text').text as string;
  const { prompt, referenced_image_paths: files } = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  assert.deepEqual(files.map((path: string) => path.split('/').at(-1)), [fileOf(1), 'v1.png', fileOf(2)]);
  assert.match(prompt, /như reference image 2.*Reference image 1 is the base.*Use the other reference image only for the style/s);
});

test('one that was taken off the library, and whose file has gone too, is left out the next time, and without a base like that the person hears why not', async (t) => {
  const m = await project(t);
  const { store } = await open(t, m.server);
  for (const n of [1, 2, 3]) await m.ref(n);
  await m.page.project();
  assert.equal((await m.put({ ...lib(sample(1, { isBase: true }), sample(2, { name: 'ao_dai' }), sample(3, { name: 'kiem' })), base: { [m.board.id]: fileOf(1) } })).status, 200);
  await store.openBoard(m.slug);
  await until(() => store.get().project!.libraries.length === 1);
  store.setBoard({ variants: 1 });
  const { request } = await store.makeRequest({ kind: 'new', text: 'áo dài' });
  const shot = () => store.get().open!.requests.find(({ id }) => id === request)!.shots[0]!;
  assert.deepEqual([shot().base, shot().samples], [fileOf(1), [fileOf(2), fileOf(3)]]);
  const fails = async () => {
    writeFileSync(join(m.server.project, 'asset-board/boards', m.slug, 'inbox', shot().file.replace('.png', '.error.txt')), 'Hết lượt');
    await until(() => shot().state === 'failed', PATIENCE);
  };
  await fails();
  store.removeSamples('mem', [fileOf(2)]);
  await store.flush();
  await store.resumeRequests([request]);
  assert.deepEqual(shot().samples, [fileOf(2), fileOf(3)], 'with its file it still goes along as before');
  await fails();
  rmSync(m.at('refs', fileOf(2)));
  await store.resumeRequests([request]);
  assert.deepEqual([shot().state, shot().samples], ['waiting', [fileOf(3)]]);
  assert.doesNotMatch(readFileSync(join(m.server.project, 'asset-board/boards', m.slug, 'requests', `${request}.md`), 'utf8'), new RegExp(fileOf(2)));
  await fails();
  store.removeSamples('mem', [fileOf(1)]);
  await store.flush();
  rmSync(m.at('refs', fileOf(1)));
  await assert.rejects(store.resumeRequests([request]), /Thiếu file khuôn chung của ảnh này/);
  assert.equal(shot().state, 'failed');
});
