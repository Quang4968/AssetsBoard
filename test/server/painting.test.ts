/** What requests wait for is drawn by ChatGPT and laid into the inbox. A real server with a real project; the other side is dev/fake-codex.mjs. */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { AT_ONCE } from '../../src/shared/types.ts';
import type { BoardFull, Painter, Pays, Request, Shot } from '../../src/shared/types.ts';
import type { ChatGpt } from '../../src/server/chatgpt.ts';
import { createPainting, type Parts } from '../../src/server/painting.ts';
import { noPicture, Trouble } from '../../src/server/trouble.ts';
import { asked, codex, item, listen, pageOf, png, request, serve, sleep, tempFolder, until, variant } from './help.ts';

const STYLE = { format: 1, id: 'mem', name: 'Mềm', rules: 'soft', refs: ['a.png'] };
const shot = (id: string, n: number, more: Partial<Shot> = {}): Shot =>
  ({ ...request(id, ['gau']).shots[0]!, file: `${id}-s${String(n).padStart(2, '0')}.png`, prompt: `gấu bông số ${n}`, ...more });

async function board(t: TestContext, scenario: object = {}) {
  const it = codex(t, scenario);
  const opened: string[] = [];
  const server = await serve(t, tempFolder(t), { chatgpt: { program: it.program, openAddress: (address) => { opened.push(address); } } });
  const page = pageOf(server);
  const full = await page.create('Đồ chơi');
  const home = `/api/boards/${full.slug}`;
  await page.ok('PUT', `${home}/items`, [item('Gấu', { id: 'gau' })]);
  const save = (one: Request) => page.ok('PUT', `${home}/requests/${one.id}`, { request: one, text: 'để đọc' });
  const inbox = join(server.project, 'asset-board/boards', full.slug, 'inbox');
  return {
    ...it, server, page, opened, home, save, slug: full.slug,
    /** A request for so many pictures, on the disk. */
    async make(id: string, count: number, more: Partial<Request> = {}, each: Partial<Shot> = {}) {
      const one = request(id, ['gau'], { by: 'chatgpt', shots: Array.from({ length: count }, (_, n) => shot(id, n + 1, each)), ...more });
      await save(one);
      return one;
    },
    draw: (...requests: string[]) => page.ok<Painter>('POST', `${home}/draw`, { requests, pays: 'plan' }),
    agree: (pays: Pays, ...requests: string[]) => page.ok<Painter>('POST', `${home}/draw`, { requests, pays }),
    /** Without what is still being written. */
    inbox: () => (existsSync(inbox) ? readdirSync(inbox).filter((file) => !file.startsWith('.')).sort() : []),
    said: (file: string) => readFileSync(join(inbox, file), 'utf8'),
    /** The words of each picture that was asked for, in order. */
    prompts: () => asked(it.path).filter(({ method }) => method === 'turn/start').map(({ params }) => JSON.parse(params.input[0].text.slice(params.input[0].text.indexOf('{'), params.input[0].text.lastIndexOf('}') + 1)).prompt as string),
    /** The page takes a file in: the request says so first, then the file goes. */
    async takeIn(one: Request, file: string, state: 'done' | 'failed' = 'done') {
      const next = { ...one, shots: one.shots.map((other) => (other.file.startsWith(file.split('.')[0]!) ? { ...other, state } : other)) };
      await save(next);
      await page.ok('DELETE', `${home}/inbox/${file}`);
      return next;
    },
  };
}

suite('drawing', { concurrency: true }, () => {
  test('every picture comes into the inbox, and every page hears how far it is', async (t) => {
    const it = await board(t);
    const events = await listen(t, it.server, 'page-2');
    assert.equal((await events.next('hello')).painter!.state, 'looking');
    await it.make('R001kqvm', 2);
    const painter = await it.draw('R001kqvm');
    assert.deepEqual(painter.drawing, ['R001kqvm-s01.png', 'R001kqvm-s02.png']);
    assert.deepEqual((await events.next('painter')).painter.drawing.length, 2);
    await until(() => it.inbox().length === 2);
    assert.deepEqual(it.inbox(), ['R001kqvm-s01.png', 'R001kqvm-s02.png']);
    assert.equal((await events.next('inbox')).slug, it.slug, 'and the page is told of it like of any other picture');
    assert.deepEqual(it.prompts().sort(), ['gấu bông số 1', 'gấu bông số 2']);
    // Afterwards it looks what is left to the person.
    const last = await until(() => events.all.findLast((event) => event.type === 'painter' && event.painter.state === 'ready' && !event.painter.drawing.length));
    assert.deepEqual([last.type === 'painter' && last.painter.account, last.type === 'painter' && last.painter.used, it.server.drawing()], ['lan@example.test', 21, 0]);
  });

  test('the pictures that go along are those of the request, with their whole path', async (t) => {
    const it = await board(t);
    await it.page.ok('PUT', '/api/styles/mem/refs/a.png', png());
    await it.page.ok('PUT', '/api/styles/mem', STYLE);
    await it.page.ok('PUT', `${it.home}/images/v1.png`, png());
    await it.page.ok('PUT', `${it.home}/items`, [{ ...item('Gấu', { id: 'gau' }), variants: [variant('v1', { requestId: null })] }]);
    await it.make('R001kqvm', 1, { styleId: 'mem' }, { from: 'v1' });
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === 1);
    const [{ params }] = asked(it.path).filter(({ method }) => method === 'turn/start') as [{ params: any }, ...unknown[]];
    const { referenced_image_paths: files } = JSON.parse(params.input[0].text.slice(params.input[0].text.indexOf('{'), params.input[0].text.lastIndexOf('}') + 1));
    const home = realpathSync(join(it.server.project, 'asset-board'));
    assert.deepEqual(files, [join(home, 'styles/mem/refs/a.png'), join(home, 'boards', it.slug, 'images/v1.png')]);
  });

  test('a picture that is missing, or a link to elsewhere, never gets to ChatGPT', { skip: process.platform === 'win32' && 'links need special rights on Windows' }, async (t) => {
    const it = await board(t);
    const refs = join(it.server.project, 'asset-board/styles/mem/refs');
    await it.page.ok('PUT', '/api/styles/mem/refs/a.png', png());
    await it.page.ok('PUT', '/api/styles/mem', STYLE);
    const secret = join(tempFolder(t), 'rieng-tu.png');
    writeFileSync(secret, png());
    rmSync(join(refs, 'a.png'));
    symlinkSync(secret, join(refs, 'a.png'));
    await it.make('R001kqvm', 1, { styleId: 'mem' });
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === 1);
    assert.equal(it.said('R001kqvm-s01.error.txt'), 'Không thấy file ảnh mẫu “a.png” trong project nên chưa nhờ ChatGPT vẽ.');
    assert.deepEqual(it.prompts(), []);
  });

  test(`${AT_ONCE} at a time, the first ones first`, async (t) => {
    const it = await board(t, { delay: 150 });
    await it.make('R001kqvm', AT_ONCE + 2);
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === AT_ONCE);
    await sleep(60);
    assert.equal(it.prompts().length, AT_ONCE, 'the others wait for their turn');
    assert.equal(it.server.drawing(), AT_ONCE + 2);
    await until(() => it.inbox().length === AT_ONCE + 2);
    assert.deepEqual(new Set(it.prompts().slice(0, AT_ONCE)), new Set(Array.from({ length: AT_ONCE }, (_, n) => `gấu bông số ${n + 1}`)));
  });

  test('asked for once more while it is drawn, or before the page has taken it in: nothing is drawn twice', async (t) => {
    const it = await board(t, { delay: 100 });
    let one = await it.make('R001kqvm', 2);
    await Promise.all([it.draw('R001kqvm'), it.draw('R001kqvm')]);
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === 2);
    await it.draw('R001kqvm');
    // The page takes one after the other in, and saves the request each time.
    for (const file of ['R001kqvm-s01.png', 'R001kqvm-s02.png']) one = await it.takeIn(one, file);
    await it.draw('R001kqvm');
    await sleep(150);
    assert.deepEqual([it.prompts().length, it.server.drawing()], [2, 0]);
  });

  test('a request that is given up is drawn no further, and taken up again it goes on', async (t) => {
    const it = await board(t, { draw: 'silent' });
    const one = await it.make('R001kqvm', AT_ONCE + 1);
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === AT_ONCE);
    const all = (state: Shot['state']) => ({ ...one, shots: one.shots.map((other) => ({ ...other, state })) });
    await it.save(all('cancelled'));
    await until(() => it.server.drawing() === 0);
    await until(() => asked(it.path).filter(({ method }) => method === 'turn/interrupt').length === AT_ONCE);
    assert.deepEqual([it.inbox(), it.prompts().length], [[], AT_ONCE], 'what waited for its turn never began');
    it.set({ draw: 'well' });
    await it.save(all('waiting'));
    await until(() => it.inbox().length === AT_ONCE + 1);
  });

  test('what waits for its turn is drawn in the words its request has by then', async (t) => {
    const it = await board(t, { delay: 120 });
    const one = await it.make('R001kqvm', AT_ONCE + 1);
    await it.draw('R001kqvm');
    await it.save({ ...one, shots: one.shots.map((other) => ({ ...other, prompt: `${other.prompt}, nơ đỏ` })) });
    await until(() => it.inbox().length === AT_ONCE + 1);
    assert.equal(it.prompts().at(-1), `gấu bông số ${AT_ONCE + 1}, nơ đỏ`);
  });

  test('refused: the reason comes in place of the picture, the others go on, and it can be asked for again', async (t) => {
    const it = await board(t, { draw: { 'số 1': 'refuse', '': 'well' } });
    let one = await it.make('R001kqvm', 2);
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === 2);
    assert.deepEqual(it.inbox(), ['R001kqvm-s01.error.txt', 'R001kqvm-s02.png']);
    assert.match(it.said('R001kqvm-s01.error.txt'), /^ChatGPT từ chối vẽ, /);
    one = await it.takeIn(await it.takeIn(one, 'R001kqvm-s02.png'), 'R001kqvm-s01.error.txt', 'failed');
    it.set({ draw: 'well' });
    await it.save({ ...one, shots: one.shots.map((other) => (other.state === 'failed' ? { ...other, state: 'waiting' } : other)) });
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === 1);
    assert.deepEqual([it.inbox(), it.prompts().length], [['R001kqvm-s01.png'], 3]);
  });

  test('nothing left: all that waits is told the same at once, and nothing more is begun', async (t) => {
    const it = await board(t, { draw: 'spent', delay: 80 });
    await it.make('R001kqvm', AT_ONCE + 5);
    it.set({ spent: true });
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === AT_ONCE + 5);
    assert.ok(it.inbox().every((file) => /^Hết lượt vẽ của ChatGPT, có lại lúc /.test(it.said(file))));
    assert.equal(it.prompts().length, AT_ONCE);
    await until(async () => (await it.page.ok<Painter>('GET', '/api/painter')).state === 'spent');
  });

  test('an item that is removed takes its pictures along, and undone it gets them after all', async (t) => {
    const it = await board(t, { draw: 'silent' });
    const bear = (await it.page.load(it.slug)).items[0]!;
    const shots = [shot('R001kqvm', 1), shot('R001kqvm', 2, { items: ['gau', 'tho'], columns: 2 })];
    await it.page.ok('PUT', `${it.home}/items`, [item('Thỏ', { id: 'tho' })]);
    await it.save(request('R001kqvm', ['gau'], { by: 'chatgpt', shots }));
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === 2);
    assert.equal(it.server.drawing(), 3, 'a sheet with two items brings two pictures');
    await it.page.ok('DELETE', `${it.home}/items`, ['gau']);
    await until(() => it.server.drawing() === 2);
    it.set({ draw: 'well' });
    await it.page.ok('PUT', `${it.home}/items`, [bear]);
    await until(() => it.inbox().includes('R001kqvm-s01.png'));
  });

  test('what costs more than the person has agreed to is not begun', async (t) => {
    const it = await board(t, { spent: true, credits: true });
    assert.equal((await it.page.ok<Painter>('GET', '/api/painter')).pays, 'credits');
    let one = await it.make('R001kqvm', 2);
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === 2);
    assert.match(it.said('R001kqvm-s01.error.txt'), /vẽ tiếp sẽ trừ vào credit đã mua\.$/);
    assert.deepEqual(it.prompts(), []);
    for (const file of it.inbox()) one = await it.takeIn(one, file, 'failed');
    await it.save({ ...one, shots: one.shots.map((other) => ({ ...other, state: 'waiting' })) });
    await it.agree('credits', 'R001kqvm');
    await until(() => it.inbox().filter((file) => file.endsWith('.png')).length === 2);
  });

  test('not for it: a request of the chat, one of another machine, and one whose picture has left the board', async (t) => {
    const it = await board(t);
    await it.make('R001kqvm', 1, { by: undefined });
    await it.make('R002kqvm', 1);
    await it.make('R003kqvm', 1, {}, { from: 'khong-con' });
    rmSync(join(it.server.project, 'asset-board/boards', it.slug, 'requests/R002kqvm.md'));
    assert.deepEqual((await it.draw('R001kqvm', 'R002kqvm', 'R003kqvm', 'R009kqvm')).drawing, []);
    await sleep(80);
    assert.deepEqual([it.prompts(), it.inbox()], [[], []]);
  });

  test('a board that is removed meanwhile takes its pictures along, and leaves no folder behind', async (t) => {
    const it = await board(t, { delay: 150 });
    await it.make('R001kqvm', AT_ONCE + 1);
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === AT_ONCE);
    await it.page.ok('DELETE', it.home);
    assert.equal(it.server.drawing(), 0);
    await sleep(250);
    assert.deepEqual([existsSync(join(it.server.project, 'asset-board/boards', it.slug)), it.prompts().length], [false, AT_ONCE]);
  });

  test('a server that stops lets go at once: what was not drawn still waits, and Codex is gone', async (t) => {
    const it = await board(t, { draw: 'silent' });
    await it.make('R001kqvm', 2);
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === 2);
    const { pid } = asked(it.path)[0]!;
    const start = Date.now();
    await it.server.stop();
    assert.ok(Date.now() - start < 3000);
    await until(() => { try { process.kill(pid, 0); return false; } catch { return true; } });
    assert.deepEqual(it.inbox(), []);
    const saved = JSON.parse(readFileSync(join(it.server.project, 'asset-board/boards', it.slug, 'requests/R001kqvm.json'), 'utf8')) as Request;
    assert.deepEqual([saved.by, saved.shots.map(({ state }) => state)], ['chatgpt', ['waiting', 'waiting']]);
    // Whoever opens the project again is not surprised: nothing is drawn before somebody asks for it.
    const next = await serve(t, it.server.project, { chatgpt: { program: it.program, openAddress() {} } });
    assert.equal((await pageOf(next).load(it.slug)).requests[0]!.by, 'chatgpt');
    await sleep(80);
    assert.equal(it.prompts().length, 2);
  });
});

suite('who may ask', { concurrency: true }, () => {
  test('a server that was not told of ChatGPT knows nothing of it', async (t) => {
    const server = await serve(t);
    const page = pageOf(server);
    assert.equal((await page.project()).paints, false);
    await page.create('Đồ chơi');
    for (const [method, path, body] of [['GET', '/api/painter'], ['POST', '/api/painter/signin'], ['POST', '/api/painter/app'], ['POST', '/api/boards/do-choi/draw', { requests: ['R001'], pays: 'plan' }]] as const) {
      const { status, json } = await page.call(method, path, body);
      assert.deepEqual([status, json.error], [404, 'Ở đây không nhờ ChatGPT vẽ được. Hãy chép yêu cầu rồi dán vào chat.'], path);
    }
    const events = await listen(t, server);
    assert.equal((await events.next('hello')).painter, undefined);
  });

  test('only with the key, and only the window that writes', async (t) => {
    const it = await board(t);
    await it.make('R001kqvm', 1);
    assert.equal((await it.page.project()).paints, true);
    const ask = { requests: ['R001kqvm'], pays: 'plan' };
    assert.equal((await it.page.call('POST', `${it.home}/draw`, ask, { authorization: 'Bearer nonsense' })).status, 401);
    for (const odd of [{ ...ask, requests: ['../R001'] }, { ...ask, requests: 'R001kqvm' }, { requests: ['R001kqvm'] }, { ...ask, pays: 'gold' }, null]) {
      assert.equal((await it.page.call('POST', `${it.home}/draw`, odd)).status, 400, JSON.stringify(odd));
    }
    assert.equal((await it.page.call('POST', '/api/boards/khong-co/draw', ask)).status, 404);
    await listen(t, it.server);
    const other = await serve(t, it.server.project, { port: 0, chatgpt: { program: it.program, openAddress() {} } });
    const { status, json } = await pageOf(other, 'page-9').call('POST', `${it.home}/draw`, ask);
    assert.deepEqual([status, /chỉ xem|đang mở|đang sửa/.test(json.error)], [423, true], json.error);
    assert.deepEqual(it.prompts(), []);
  });

  test('the pages that are opened in the browser are named by the server alone', async (t) => {
    const it = await board(t, { account: null });
    assert.equal((await it.page.ok<Painter>('GET', '/api/painter')).state, 'out');
    assert.equal((await it.page.ok<Painter>('POST', '/api/painter/signin', { address: 'https://evil.example' })).state, 'signing');
    await it.page.ok('POST', '/api/painter/app', { address: 'https://evil.example' });
    assert.deepEqual(it.opened.map((address) => new URL(address).host), ['auth.openai.com', 'chatgpt.com']);
    it.set({ account: undefined });
    await until(async () => (await it.page.ok<Painter>('GET', '/api/painter')).state === 'ready');
  });

  test('neither the account nor the words of a request get into the log', async (t) => {
    const lines: string[] = [];
    const it = codex(t, { draw: { bí: 'crash', '': 'refuse' } });
    const server = await serve(t, tempFolder(t), { log: (line) => { lines.push(line); }, chatgpt: { program: it.program, openAddress() {} } });
    const page = pageOf(server);
    const { slug } = await page.create('Đồ chơi') as BoardFull;
    await page.ok('PUT', `/api/boards/${slug}/items`, [item('Gấu', { id: 'gau' })]);
    const one = request('R001kqvm', ['gau'], { by: 'chatgpt', shots: [shot('R001kqvm', 1, { prompt: 'món bí mật' }), shot('R001kqvm', 2)] });
    await page.ok('PUT', `/api/boards/${slug}/requests/R001kqvm`, { request: one, text: '' });
    await page.ok('POST', `/api/boards/${slug}/draw`, { requests: ['R001kqvm'], pays: 'plan' });
    await until(() => readdirSync(join(server.project, 'asset-board/boards', slug, 'inbox')).length === 2);
    assert.doesNotMatch(lines.join('\n'), /bí mật|example\.test/);
  });
});

/** The queue alone, with a ChatGPT and a disk that do what they are told. */
function queue(count: number, more: Partial<Parts> = {}) {
  const one = request('R001kqvm', ['gau'], { by: 'chatgpt', shots: Array.from({ length: count }, (_, n) => shot('R001kqvm', n + 1)) });
  const full = { slug: 'a', items: [item('Gấu', { id: 'gau' })], requests: [one], unreadable: [], elsewhere: [] } as unknown as BoardFull;
  const [begun, landed, kept, waits]: [string[], string[], string[], (string | null)[]] = [[], [], [], []];
  const it = { begun, landed, kept, waits, full, answer: (_prompt: string): Error | null => null, disk: (): Error | boolean => true };
  const chatgpt: ChatGpt = {
    account: () => ({ state: 'ready', account: null, plan: 'plus', pays: 'plan', used: 1, back: null }), async look() {}, async signIn() {}, async stop() {},
    async draw({ prompt }) {
      begun.push(prompt);
      await sleep(5);
      const error = it.answer(prompt);
      if (error) throw error;
      return { picture: png(), async taken() { kept.push(prompt); } };
    },
  };
  const painting = createPainting({
    chatgpt, read: async () => ({ full, styles: [] }), inbox: async () => landed, find: async () => null, why: () => 'Ổ đĩa đã đầy.', failed() {}, pauses: [20, 40],
    async put(_slug, file) { const says = it.disk(); if (says instanceof Error) throw says; if (says) landed.push(file); return says; },
    changed() { const { waits: now } = painting.painter(); if (now !== waits.at(-1)) waits.push(now); }, ...more,
  });
  return Object.assign(it, painting);
}

suite('what takes a while', { concurrency: true }, () => {
  test('without a line nothing fails: it waits, one goes ahead to see, and then all go on', async () => {
    const it = queue(AT_ONCE + 4);
    let isCut = true;
    it.answer = () => (isCut ? noPicture({ codexErrorInfo: { httpConnectionFailed: {} } }, '') : null);
    await it.draw('a', ['R001kqvm'], 'plan');
    await until(() => it.waits.includes('Mất kết nối với ChatGPT, có mạng lại sẽ tự vẽ tiếp'));
    assert.equal(it.begun.length, AT_ONCE);
    await until(() => it.begun.length > AT_ONCE);
    await sleep(3);
    assert.equal(it.begun.length, AT_ONCE + 1, 'only one of them tries');
    assert.deepEqual([it.landed, it.painter().drawing.length], [[], AT_ONCE + 4], 'nobody is told that a picture failed');
    isCut = false;
    await until(() => it.landed.length === AT_ONCE + 4);
    assert.deepEqual(it.painter().waits, null);
  });

  test('a disk that takes nothing: the picture is kept, and no further one is paid for', async () => {
    const it = queue(AT_ONCE + 4);
    let isFull = true;
    it.disk = () => (isFull ? new Error('ENOSPC') : true);
    await it.draw('a', ['R001kqvm'], 'plan');
    await until(() => it.waits.includes('Ổ đĩa đã đầy.'));
    await sleep(120);
    assert.deepEqual([it.begun.length, it.kept.length], [AT_ONCE, 0], 'the files of Codex stay as long as there is no other');
    isFull = false;
    await until(() => it.landed.length === AT_ONCE + 4);
    assert.deepEqual([it.kept.length, it.painter().waits], [AT_ONCE + 4, null]);
  });

  test('a board whose folder is gone is left alone, and its file of a request that Git has away for a moment is not', async () => {
    const it = queue(AT_ONCE + 4);
    it.disk = () => false;
    await it.draw('a', ['R001kqvm'], 'plan');
    await until(() => !it.painter().drawing.length);
    assert.deepEqual([it.begun.length, it.landed], [AT_ONCE, []]);
    const other = queue(2);
    await other.draw('a', ['R001kqvm'], 'plan');
    other.full.requests = [];
    other.follow('a');
    await until(() => other.landed.length === 2);
  });

  test('another server has the project now: what was not begun is left to that one', async () => {
    const it = queue(AT_ONCE + 4);
    await it.draw('a', ['R001kqvm'], 'plan');
    it.letGo();
    assert.equal(it.painter().drawing.length, AT_ONCE);
    await until(() => it.landed.length === AT_ONCE);
    await sleep(30);
    assert.equal(it.begun.length, AT_ONCE);
  });

  test('something nobody thought of is told as such, and goes no further than its picture', async () => {
    const it = queue(2);
    it.answer = (prompt) => (prompt.endsWith('1') ? new TypeError('x is not a function') : null);
    await it.draw('a', ['R001kqvm'], 'plan');
    await until(() => it.landed.length === 2);
    assert.deepEqual(it.landed.toSorted(), ['R001kqvm-s01.error.txt', 'R001kqvm-s02.png']);
    assert.ok(!(it.answer('1') instanceof Trouble));
  });
});

test('whoever draws keeps the project, also while nobody looks at it', async (t) => {
  const it = await board(t, { draw: 'silent' });
  await it.make('R001kqvm', 1);
  await it.draw('R001kqvm');
  // No page listens. Without the drawing the lock would be given back after a while, see lock.test.ts.
  const other = await serve(t, it.server.project, { port: 0 });
  assert.equal((await pageOf(other, 'page-9').project()).writer, false);
});
