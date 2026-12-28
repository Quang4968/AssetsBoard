/** Each of the three AIs looks at a sheet of a library: what it gets to see and to read, and what of its answer reaches the page. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { pack } from '../../connector/pack.mjs';
import { fakeClaude } from '../../dev/fake-claude.mjs';
import { encodePng } from '../../dev/png.mjs';
import type { ServerOptions } from '../../src/server/server.ts';
import type { Local, Terms } from '../../src/shared/types.ts';
import { chance } from '../core/sample.ts';
import { asked, codex, later, pageOf, png, serve, tempFolder, until } from './help.ts';

const KEY = 'AIzaSy-this.is_a-test-key-0123456789';
const FILES = ['kho-a.png', 'kho-b.png'];

async function library(t: TestContext, options: Partial<ServerOptions>) {
  const server = await serve(t, undefined, options);
  const page = pageOf(server);
  await page.ok('PUT', '/api/styles/mem', { format: 1, id: 'mem', name: 'Mềm', rules: 'soft pastel', refs: [] });
  await page.ok('PUT', '/api/styles/mem/library', { format: 1, id: 'mem', base: {}, pictures: [{ file: FILES[0], name: 'Nu/toc_dai', words: '' }, { file: FILES[1], name: 'kiem', words: '' }] });
  const sheet = png(8, 6);
  const look = (by: string, more: object = {}) => page.call('POST', '/api/styles/mem/look', { by, files: FILES, sheet: sheet.toString('base64'), wantsRules: true, terms: null, ...more });
  return { server, page, look, sheet };
}
/** What stands under each id, as an AI sends it. */
const notes = (all: Record<string, string>) => ({ items: Object.entries(all).map(([id, note]) => ({ id, note })) });
const ALL = { 1: 'tóc dài, nữ, long hair', 2: 'kiếm, sword', rules: 'Soft shapes.', meaning: 'Hình mềm.' };
const SAID = { words: [{ file: FILES[0], words: ALL[1] }, { file: FILES[1], words: ALL[2] }], proposal: { rules: ALL.rules, meaning: ALL.meaning } };

/** A machine on which Gemini is asked with a key. `answer`: what it writes. */
async function withGemini(t: TestContext, answer: object) {
  const home = tempFolder(t);
  const bodies: any[] = [];
  const web = (async (_: string, { body }: { body?: string } = {}) => {
    if (body) bodies.push(JSON.parse(body));
    return new Response(JSON.stringify(body ? { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: JSON.stringify(answer) }] }] } : { models: [] }));
  }) as unknown as typeof fetch;
  const m = await library(t, { writers: { folder: join(home, 'app'), home, fetch: web } });
  await m.page.ok('PUT', '/api/writers/gemini', { key: KEY });
  return { ...m, bodies };
}

test('Gemini sees the sheet, the names of the files and the rules, and its words come back by file', async (t) => {
  const m = await withGemini(t, notes(ALL));
  assert.deepEqual((await m.look('gemini')).json, SAID);
  const { input, response_format: format } = m.bodies.at(-1);
  assert.deepEqual(input.map(({ type }: { type: string }) => type), ['text', 'image']);
  assert.ok(Buffer.from(input[1].data, 'base64').equals(m.sheet));
  assert.match(input[0].text, /The rules the artist has by now:\nsoft pastel\nThe names of the files:\n1\. "Nu\/toc_dai"\n2\. "kiem"$/);
  assert.deepEqual(format.schema.required, ['items']);
  assert.deepEqual((await m.look('gemini', { wantsRules: false })).json.proposal, null);
  assert.doesNotMatch(m.bodies.at(-1).input[0].text, /soft pastel/, 'nobody has said that these go along');
});

test('one that has nothing to say is told so, and a gap costs the others nothing', async (t) => {
  const none = await withGemini(t, { items: [] });
  const { status, json } = await none.look('gemini');
  assert.deepEqual([status, json.error], [502, 'AI không viết gì cả. Thử lại lần nữa.']);
  assert.deepEqual((await (await withGemini(t, notes({ 2: 'kiếm' }))).look('gemini')).json, { words: [{ file: FILES[1], words: 'kiếm' }], proposal: null });
});

test('what a page sends has to be a sheet of this library', async (t) => {
  const m = await withGemini(t, notes(ALL));
  assert.equal((await m.look('gemini', { files: ['x.png'] })).status, 404);
  assert.equal((await m.page.call('POST', '/api/styles/khac/look', { by: 'gemini', files: FILES, sheet: m.sheet.toString('base64') })).status, 404);
  for (const bad of [{ files: [] }, { files: Array.from({ length: 31 }, () => FILES[0]) }, { files: 'x' }, { sheet: 'AAAA' }, { sheet: 3 }, { by: 'somebody' }]) assert.equal((await m.look('gemini', bad)).status, 400, JSON.stringify(bad).slice(0, 60));
  assert.equal(m.bodies.length, 0, 'none of that has gone out');
  const plain = await library(t, {});
  assert.equal((await plain.look('gemini')).status, 404, 'where no AI writes');
});

test('ChatGPT is asked with the account the person has agreed to', async (t) => {
  const it = codex(t, { models: ['gpt-6.1-terra'] });
  const m = await library(t, { writers: { folder: tempFolder(t), home: tempFolder(t) }, chatgpt: { openAddress: () => {}, program: it.program } });
  const { who, pays } = await m.page.ok<{ who: string; pays: Terms['pays'] }>('GET', '/api/painter');
  const { json } = await m.look('chatgpt', { terms: { who, pays } });
  assert.deepEqual(json.words, [{ file: FILES[0], words: 'Nu toc dai, tròn, vàng' }, { file: FILES[1], words: 'kiem, tròn, vàng' }]);
  assert.match(json.proposal.rules, /^Soft rounded shapes/);
  const { params } = asked(it.path).find(({ method }) => method === 'turn/start')!;
  assert.deepEqual(params.input.map(({ type }: { type: string }) => type), ['image', 'text']);
  assert.match((await m.look('chatgpt', { terms: { who: 'somebody else', pays } })).json.error, /đổi sang tài khoản khác/);
});

/** Claude in its app on this machine, with the connector as it is packed. */
async function withClaude(t: TestContext, shrink?: (png: Buffer, side: number) => Buffer) {
  const home = tempFolder(t);
  const claude = fakeClaude(home, { sends: false });
  later(t, async () => { await claude.quit(); assert.deepEqual(claude.failures, []); });
  const dist = tempFolder(t);
  mkdirSync(join(dist, 'connector'));
  writeFileSync(join(dist, 'connector/Asset-Board.mcpb'), pack());
  const m = await library(t, { dist, log: () => {}, writers: { folder: join(home, 'app'), home, openAddress: claude.open, shrink, claude: { app: claude.app, times: { start: 10_000, late: 10_000, lull: 10_000 } } } });
  await m.page.ok('PUT', '/api/writers/claude', { way: 'here' });
  await claude.app.show();
  await until(async () => (await m.page.ok<Local>('GET', '/api/writers/claude/here')).state === 'ready');
  claude.opened.length = 0;
  const code = () => until(() => /yêu cầu ([A-Z]\d[A-Z]\d)/.exec(new URL(claude.opened.at(-1) ?? 'x:').searchParams.get('q') ?? '')?.[1]);
  return { ...m, claude, code };
}

suite('Claude in its app', () => {
  test('it reads the sheet through the connector as it is, hears what is missing, and rules and meaning come under ids of their own', async (t) => {
    const m = await withClaude(t);
    const answer = m.look('claude');
    const request = await m.code();
    const line = m.claude.line()!;
    const { text, pictures } = await line.call('read_request', { request });
    assert.match(text, /^Request \w+: words for the pictures of a style\. /);
    assert.match(text, /call send_description with request "\w+" and a text under each of these ids, all of them in one call\.$/);
    assert.equal(pictures.length, 1);
    const send = (all: object) => line.call('send_description', { request, descriptions: Object.entries(all).map(([id, said]) => ({ id, text: said })) });
    const first = await send({ 1: ALL[1], rules: ALL.rules });
    assert.deepEqual([first.isError, first.text], [true, 'Still missing: 2, meaning. Send a text for each of these. The others are there.']);
    assert.equal((await send({ 2: ALL[2], meaning: ALL.meaning })).isError, false);
    assert.deepEqual((await answer).json, SAID);
  });

  test('a sheet goes along as large as it fits, and it is never spoken of without being there', async (t) => {
    const large = (side: number) => Buffer.alloc(side * 190);
    const sides: number[] = [];
    const m = await withClaude(t, (_, side) => { sides.push(side); return large(side); });
    // So much that the PNG itself does not fit.
    const random = chance(5);
    const noise = Uint8Array.from({ length: 400 * 400 * 4 }, () => random(256));
    const sheet = encodePng(noise, 400, 400).toString('base64');
    assert.ok(sheet.length > 140_000, `${sheet.length}`);
    const answer = m.look('claude', { sheet, wantsRules: false });
    const request = await m.code();
    const { pictures } = await m.claude.line()!.call('read_request', { request });
    assert.deepEqual([sides, pictures.map(({ mimeType }) => mimeType), Buffer.from(pictures[0]!.data, 'base64').length], [[768, 512], ['image/jpeg'], 512 * 190]);
    await m.claude.line()!.call('send_description', { request, descriptions: [{ id: '1', text: 'x' }, { id: '2', text: 'y' }] });
    assert.equal((await answer).status, 200);
    const bare = await withClaude(t);
    const { status, json } = await bare.look('claude', { sheet });
    assert.deepEqual([status >= 400, json.error], [true, 'Bản chạy trong trình duyệt không thu nhỏ được ảnh nên Claude trên máy này chưa xem được kho. Chọn AI khác để xem.']);
    assert.deepEqual(bare.claude.opened, [], 'the person is not sent to the app for nothing');
  });
});
