/** What requests wait for is drawn by ChatGPT and laid into the inbox. A real server with a real project; the other side is dev/fake-codex.mjs. */
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { AT_ONCE } from '../../src/shared/types.ts';
import type { BoardFull, Painter, Pays, Request, Shot, Terms } from '../../src/shared/types.ts';
import type { ChatGpt } from '../../src/server/chatgpt.ts';
import { LOCK } from '../../src/server/lock.ts';
import { createPainting, type Parts } from '../../src/server/painting.ts';
import { openProject } from '../../src/server/project.ts';
import { noPicture } from '../../src/server/trouble.ts';
import { asked, codex, item, later, listen, NO_LINKS, pageOf, png, request, serve, sleep, tempFolder, until, variant } from './help.ts';

/** What the person agrees to: the account that the stand-in has, unless it is told otherwise. */
const terms = (pays: Pays = 'plan', who = 'lan@example.test plus -'): Terms => ({ who, pays });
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
    draw: (...requests: string[]) => page.ok<Painter>('POST', `${home}/draw`, { requests, terms: terms() }),
    agree: (to: Terms, ...requests: string[]) => page.ok<Painter>('POST', `${home}/draw`, { requests, terms: to }),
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
    const home = realpathSync.native(join(it.server.project, 'asset-board'));
    assert.deepEqual(files, [join(home, 'styles/mem/refs/a.png'), join(home, 'boards', it.slug, 'images/v1.png')].map((path) => path.replaceAll('\\', '/')));
  });

  test('a picture that is missing, or a link to elsewhere, never gets to ChatGPT', { skip: NO_LINKS }, async (t) => {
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
    assert.match(it.said('R001kqvm-s01.error.txt'), /^Không mở được file ảnh mẫu “a\.png” nên chưa nhờ ChatGPT vẽ\. File này nằm ngoài thư mục asset-board/);
    assert.deepEqual(it.prompts(), []);
  });

  test('a file that is there and cannot be opened is not called missing', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async (t) => {
    const it = await board(t);
    await it.page.ok('PUT', '/api/styles/mem/refs/a.png', png());
    await it.page.ok('PUT', '/api/styles/mem', STYLE);
    chmodSync(join(it.server.project, 'asset-board/styles/mem/refs/a.png'), 0);
    await it.make('R001kqvm', 1, { styleId: 'mem' });
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === 1);
    assert.match(it.said('R001kqvm-s01.error.txt'), /^Không mở được file ảnh mẫu “a\.png” nên chưa nhờ ChatGPT vẽ\. Không mở được file trong thư mục asset-board: phần mềm khác/);
    assert.deepEqual(it.prompts(), []);
  });

  test(`${AT_ONCE} at a time, the first ones first`, async (t) => {
    const it = await board(t, { hold: true });
    await it.make('R001kqvm', AT_ONCE + 2);
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === AT_ONCE);
    await sleep(60);
    assert.equal(it.prompts().length, AT_ONCE, 'the others wait for their turn');
    assert.equal(it.server.drawing(), AT_ONCE + 2);
    it.set({ hold: false });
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
    const it = await board(t, { hold: true });
    const one = await it.make('R001kqvm', AT_ONCE + 1);
    await it.draw('R001kqvm');
    await it.save({ ...one, shots: one.shots.map((other) => ({ ...other, prompt: `${other.prompt}, nơ đỏ` })) });
    // The server takes the new words in behind the answer.
    await sleep(100);
    it.set({ hold: false });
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
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === AT_ONCE);
    it.set({ spent: true });
    await until(() => it.inbox().length === AT_ONCE + 5);
    assert.ok(it.inbox().every((file) => /^Hết lượt của ChatGPT, có lại lúc /.test(it.said(file))));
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
    assert.match(it.said('R001kqvm-s01.error.txt'), /làm tiếp sẽ trừ vào credit đã mua\.$/);
    assert.deepEqual(it.prompts(), []);
    for (const file of it.inbox()) one = await it.takeIn(one, file, 'failed');
    await it.save({ ...one, shots: one.shots.map((other) => ({ ...other, state: 'waiting' })) });
    await it.agree(terms('credits'), 'R001kqvm');
    await until(() => it.inbox().filter((file) => file.endsWith('.png')).length === 2);
  });

  test('the first press after agreeing to credits is enough, also for a picture that was refused before', async (t) => {
    const it = await board(t, { draw: { 'số 1': 'refuse', '': 'well' }, credits: true });
    let one = await it.make('R001kqvm', 2);
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === 2);
    one = await it.takeIn(await it.takeIn(one, 'R001kqvm-s02.png'), 'R001kqvm-s01.error.txt', 'failed');
    it.set({ draw: 'well', spent: true });
    assert.equal((await it.page.ok<Painter>('GET', '/api/painter')).pays, 'credits');
    // The page saves the request first. The server knows only the old word by then, and must not answer it with that.
    const again = { ...one, shots: one.shots.map((other) => (other.state === 'failed' ? { ...other, state: 'waiting' as const } : other)) };
    await it.save(again);
    await sleep(80);
    assert.deepEqual(it.inbox(), []);
    await it.agree(terms('credits'), 'R001kqvm');
    await until(() => it.inbox().length === 1);
    assert.deepEqual(it.inbox(), ['R001kqvm-s01.png']);
  });

  test('without a word behind it a request that is taken up again, as by an undo, is told why nothing comes', async (t) => {
    const it = await board(t, { credits: true });
    const one = await it.make('R001kqvm', 1);
    await it.draw('R001kqvm');
    await until(() => it.inbox().length === 1);
    assert.deepEqual(it.inbox(), ['R001kqvm-s01.png']);
    await it.page.ok('DELETE', `${it.home}/inbox/R001kqvm-s01.png`);
    it.set({ spent: true });
    assert.equal((await it.page.ok<Painter>('GET', '/api/painter')).pays, 'credits');
    await it.save({ ...one, shots: [{ ...one.shots[0]!, state: 'cancelled' }] });
    await it.save(one);
    await until(() => it.inbox().length === 1);
    assert.match(it.said('R001kqvm-s01.error.txt'), /credit/);
  });

  test('the whole project is away for a while, with its disk: what was drawn finds its place when it is back', async (t) => {
    const it = await board(t, { delay: 150 });
    await it.make('R001kqvm', 2);
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === 2);
    const [home, away] = ['asset-board', 'anderswo'].map((name) => join(it.server.project, name)) as [string, string];
    renameSync(home, away);
    await until(async () => (await it.page.ok<Painter>('GET', '/api/painter')).waits !== null);
    renameSync(away, home);
    assert.equal(it.server.drawing(), 2);
    assert.equal(readdirSync(join(it.path, '../generated_images')).length, 2, 'Codex still has them');
  });

  test('a request of which a part was turned away is still given up as a whole', async (t) => {
    const it = await board(t, { credits: true, draw: 'silent' });
    const one = await it.make('R001kqvm', AT_ONCE + 2);
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === AT_ONCE);
    // The plan ends while they are drawn, and one of them makes room.
    it.set({ spent: true });
    await it.page.ok('GET', '/api/painter');
    const without = (n: number) => ({ ...one, shots: one.shots.map((other, at) => (at < n ? { ...other, state: 'cancelled' as const } : other)) });
    await it.save(without(1));
    await until(() => it.inbox().length === 2);
    assert.ok(it.inbox().every((file) => /credit/.test(it.said(file))));
    await it.save(without(AT_ONCE + 2));
    await until(() => it.server.drawing() === 0);
    await until(() => asked(it.path).filter(({ method }) => method === 'turn/interrupt').length === AT_ONCE);
  });

  test('somebody else is signed in now: nothing is begun, and the person hears of it', async (t) => {
    const it = await board(t);
    await it.make('R001kqvm', 2);
    await it.agree(terms('plan', 'khac@example.test plus -'), 'R001kqvm');
    await until(() => it.inbox().length === 2);
    assert.match(it.said('R001kqvm-s01.error.txt'), /đổi sang tài khoản khác/);
    assert.deepEqual(it.prompts(), []);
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
    const it = await board(t, { hold: true });
    await it.make('R001kqvm', AT_ONCE + 1);
    await it.draw('R001kqvm');
    await until(() => it.prompts().length === AT_ONCE);
    await it.page.ok('DELETE', it.home);
    assert.equal(it.server.drawing(), 0);
    it.set({ hold: false });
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
    for (const [method, path, body] of [['GET', '/api/painter'], ['POST', '/api/painter/signin'], ['POST', '/api/painter/app'], ['POST', '/api/boards/do-choi/draw', { requests: ['R001'], terms: terms() }]] as const) {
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
    const ask = { requests: ['R001kqvm'], terms: terms() };
    assert.equal((await it.page.call('POST', `${it.home}/draw`, ask, { authorization: 'Bearer nonsense' })).status, 401);
    for (const odd of [{ ...ask, requests: ['../R001'] }, { ...ask, requests: 'R001kqvm' }, { requests: ['R001kqvm'] }, { ...ask, terms: { who: 'a', pays: 'gold' } }, { ...ask, terms: { pays: 'plan' } }, null]) {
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
    const it = codex(t, { draw: { nổ: 'crash', lời: 'words', đường: 'path', mạng: 'network', '': 'refuse' }, limits: 'odd' });
    const server = await serve(t, tempFolder(t), { log: (line) => { lines.push(line); }, chatgpt: { program: it.program, openAddress() {} } });
    const page = pageOf(server);
    const { slug } = await page.create('Đồ chơi') as BoardFull;
    await page.ok('PUT', `/api/boards/${slug}/items`, [item('Gấu', { id: 'gau' })]);
    const one = request('R001kqvm', ['gau'], { by: 'chatgpt', shots: ['món bí mật', 'gấu', 'lời', 'đường', 'mạng'].map((prompt, n) => shot('R001kqvm', n + 1, { prompt })) });
    await page.ok('PUT', `/api/boards/${slug}/requests/R001kqvm`, { request: one, text: '' });
    await page.ok('POST', `/api/boards/${slug}/draw`, { requests: ['R001kqvm'], terms: terms('unknown') });
    const came = () => readdirSync(join(server.project, 'asset-board/boards', slug, 'inbox')).length;
    await until(() => came() === 5);
    const last = request('R002kqvm', ['gau'], { by: 'chatgpt', shots: [shot('R002kqvm', 1, { prompt: 'món bí mật nổ' })] });
    await page.ok('PUT', `/api/boards/${slug}/requests/R002kqvm`, { request: last, text: '' });
    await page.ok('POST', `/api/boards/${slug}/draw`, { requests: ['R002kqvm'], terms: terms('unknown') });
    await until(() => came() === 6);
    const log = lines.join('\n');
    assert.match(log, /chatgpt: no picture, refused[^]*chatgpt: no picture, gone/);
    assert.match(log, /chatgpt: Decode error for/);
    assert.doesNotMatch(log, /bí mật|example\.test|user-AbC|rather talk|Cartoon|\/Users\/lan/);
  });
});

/** The queue alone, with a ChatGPT and a disk that do what they are told. */
function queue(t: TestContext, count: number, more: Partial<Parts> = {}) {
  const one = request('R001kqvm', ['gau'], { by: 'chatgpt', shots: Array.from({ length: count }, (_, n) => shot('R001kqvm', n + 1)) });
  const full = { slug: 'a', items: [item('Gấu', { id: 'gau' })], requests: [one], unreadable: [], elsewhere: [] } as unknown as BoardFull;
  const [begun, landed, kept, waits]: [string[], string[], string[], (string | null)[]] = [[], [], [], []];
  const [said, crowds]: [string[], number[]] = [[], []];
  let atWork = 0;
  const it = {
    begun, landed, kept, waits, full, /** What was put where no picture came. */ said, /** So many were at work whenever one more was begun. */ crowds, state: 'ready' as Painter['state'], looks: 0, answer: (_prompt: string): Error | null => null, disk: (): Error | boolean => true,
    ask: () => painting.draw('a', ['R001kqvm'], terms('plan', 'a')),
  };
  const chatgpt: Omit<ChatGpt, 'write'> = {
    account: () => ({ state: it.state, account: null, plan: 'plus', company: null, who: 'a', pays: 'plan', used: 1, back: null }), async look() { it.looks++; }, async signIn() {}, async stop() {},
    async draw({ prompt }) {
      begun.push(prompt);
      crowds.push(++atWork);
      try {
        await sleep(5);
        const error = it.answer(prompt);
        if (error) throw error;
        return { picture: png(), async taken() { kept.push(prompt); } };
      } finally { atWork--; }
    },
  };
  const painting = createPainting({
    chatgpt, read: async () => ({ full, styles: [] }), inbox: async () => landed, find: async () => null, why: () => 'Ổ đĩa đã đầy.', failed() {}, log() {}, pauses: [20, 40],
    async put(_slug, file, data) {
      const says = it.disk();
      if (says instanceof Error) throw says;
      if (says) landed.push(file);
      if (says && typeof data === 'string') said.push(data);
      return says;
    },
    changed() { const { waits: now } = painting.painter(); if (now !== waits.at(-1)) waits.push(now); }, ...more,
  });
  // Also when the test fails, or its pauses would go on for ever.
  later(t, painting.stop);
  return Object.assign(it, painting);
}

suite('what takes a while', { concurrency: true }, () => {
  test('without a line nothing fails: it waits, one goes ahead to see, and then all go on', async (t) => {
    const it = queue(t, 2 * AT_ONCE + 4, { pauses: [20, 1500] });
    let isCut = true;
    it.answer = () => (isCut ? noPicture({ codexErrorInfo: { httpConnectionFailed: {} } }, '') : null);
    await it.ask();
    await until(() => it.waits.includes('Mất kết nối với ChatGPT, có mạng lại sẽ tự vẽ tiếp'));
    assert.equal(it.begun.length, AT_ONCE);
    await until(() => it.begun.length > AT_ONCE);
    await sleep(100);
    assert.equal(it.begun.length, AT_ONCE + 1, 'only one of them tries');
    assert.deepEqual([it.landed, it.painter().drawing.length], [[], 2 * AT_ONCE + 4], 'nobody is told that a picture failed');
    isCut = false;
    it.crowds.length = 0;
    await until(() => it.landed.length === 2 * AT_ONCE + 4);
    assert.deepEqual([it.painter().waits, Math.max(...it.crowds)], [null, AT_ONCE], 'as many at once as before');
  });

  test('after a pause it is asked first whether there is a line: a picture that is only tried costs something', async (t) => {
    const it = queue(t, 3);
    it.state = 'offline';
    await it.ask();
    await until(() => it.looks >= 3);
    assert.deepEqual([it.begun, it.isAtWork(), it.painter().waits], [[], false, 'Mất kết nối với ChatGPT, có mạng lại sẽ tự vẽ tiếp']);
    it.state = 'spent';
    await until(() => it.landed.length === 3);
    assert.deepEqual([it.begun, it.landed[0]], [[], 'R001kqvm-s01.error.txt'], 'when the line is back nothing is left, and nobody draws on credits');
  });

  test('a file that somebody else holds is there: the reason says that, and one that is gone has a sentence of its own', async (t) => {
    const busy = Object.assign(new Error('EBUSY: resource busy or locked, /Users/lan/bi-mat'), { code: 'EBUSY' });
    for (const [find, why] of [
      [async () => { throw busy; }, 'Không mở được file ảnh gửi kèm “v1.png” nên chưa nhờ ChatGPT vẽ. Phần mềm khác đang dùng file.'],
      [async () => null, 'Không thấy file ảnh gửi kèm “v1.png” trong project nên chưa nhờ ChatGPT vẽ.'],
    ] as const) {
      const failures: unknown[] = [];
      const it = queue(t, 1, { find, why: () => 'Phần mềm khác đang dùng file.', failed: (error) => { failures.push(error); } });
      it.full.items[0]!.variants.push(variant('v1'));
      Object.assign(it.full.requests[0]!.shots[0]!, { from: 'v1', wish: 'nơ đỏ' });
      await it.ask();
      await until(() => it.said.length === 1);
      assert.deepEqual([it.said, it.begun, failures.length], [[why], [], why.includes('mở được') ? 1 : 0]);
    }
  });

  test('one that never comes is given up in the end, and the others do not wait for it', async (t) => {
    const it = queue(t, AT_ONCE + 4);
    it.answer = (prompt) => (prompt.endsWith(' 1') ? noPicture({ codexErrorInfo: 'serverOverloaded' }, '') : null);
    await it.ask();
    await until(() => it.landed.length === AT_ONCE + 4);
    assert.deepEqual([it.landed.at(-1), it.begun.filter((prompt) => prompt.endsWith(' 1')).length], ['R001kqvm-s01.error.txt', 5]);
    assert.deepEqual([it.painter().waits, it.isAtWork(), it.kept.length], [null, false, AT_ONCE + 3]);
  });

  test('whoever signs in meanwhile does not wait for the end of a pause', async (t) => {
    const it = queue(t, 2, { pauses: [60_000] });
    it.state = 'signing';
    it.heard();
    await it.ask();
    await until(() => it.waits.includes('Đang chờ bạn đăng nhập ChatGPT'));
    it.state = 'ready';
    it.heard();
    await until(() => it.landed.length === 2);
  });

  test('a disk that takes nothing: the picture is kept, and no further one is paid for', async (t) => {
    const it = queue(t, AT_ONCE + 4);
    let isFull = true;
    it.disk = () => (isFull ? new Error('ENOSPC') : true);
    await it.ask();
    await until(() => it.waits.includes('Ổ đĩa đã đầy.'));
    await sleep(120);
    assert.deepEqual([it.begun.length, it.kept.length], [AT_ONCE, 0], 'the files of Codex stay as long as there is no other');
    isFull = false;
    await until(() => it.landed.length === AT_ONCE + 4);
    assert.deepEqual([it.kept.length, it.painter().waits], [AT_ONCE + 4, null]);
  });

  test('a board whose folder is gone is left alone, and its file of a request that Git has away for a moment is not', async (t) => {
    const it = queue(t, AT_ONCE + 4);
    it.disk = () => false;
    await it.ask();
    await until(() => !it.painter().drawing.length);
    assert.deepEqual([it.begun.length, it.landed], [AT_ONCE, []]);
    const other = queue(t, 2);
    await other.ask();
    other.full.requests = [];
    other.follow('a');
    await until(() => other.landed.length === 2);
  });

  test('a board that is only away for a moment, with its disk or its branch, gets its pictures', async (t) => {
    const it = queue(t, AT_ONCE + 2);
    let tries = 0;
    it.disk = () => ++tries > AT_ONCE + 2;
    await it.ask();
    await until(() => it.waits.some((why) => why?.startsWith('Không thấy thư mục của board')));
    await until(() => it.landed.length === AT_ONCE + 2);
    assert.deepEqual([it.kept.length, it.begun.length], [AT_ONCE + 2, AT_ONCE + 2], 'none was thrown away or drawn twice');
  });

  test('a pause ends when the person asks for something and it draws again', async (t) => {
    const it = queue(t, 2, { pauses: [60_000] });
    let isCut = true;
    it.answer = () => (isCut ? noPicture({ codexErrorInfo: { httpConnectionFailed: {} } }, '') : null);
    await it.ask();
    await until(() => it.painter().waits !== null);
    isCut = false;
    await it.ask();
    await until(() => it.landed.length === 2);
    assert.equal(it.painter().waits, null);
  });

  test('another server has the project now: what was begun here and finds no line is not begun once more', async (t) => {
    const it = queue(t, 3);
    it.answer = () => noPicture({ codexErrorInfo: { httpConnectionFailed: {} } }, '');
    await it.ask();
    it.letGo();
    await until(() => !it.painter().drawing.length);
    await sleep(80);
    assert.deepEqual([it.begun.length, it.landed], [3, []]);
  });

  test('another server has the project now: what was not begun is left to that one', async (t) => {
    const it = queue(t, AT_ONCE + 4);
    await it.ask();
    it.letGo();
    assert.equal(it.painter().drawing.length, AT_ONCE);
    await until(() => it.landed.length === AT_ONCE);
    await sleep(30);
    assert.equal(it.begun.length, AT_ONCE);
  });

  test('a picture that comes while its board is being read is not drawn once more', async (t) => {
    let isSlow = false;
    const it = queue(t, 1, { read: async () => { const read = { full: structuredClone(it.full), styles: [] }; if (isSlow) await sleep(150); return read; }, inbox: async () => [] });
    await it.ask();
    isSlow = true;
    // Read before the picture came, and looked at when it is there.
    it.follow('a');
    await until(() => it.landed.length === 1);
    await sleep(250);
    assert.deepEqual([it.begun.length, it.painter().drawing], [1, []]);
  });

  test('something nobody thought of is told as such, and goes no further than its picture', async (t) => {
    const it = queue(t, 2);
    it.answer = (prompt) => (prompt.endsWith('1') ? new TypeError('x is not a function') : null);
    await it.ask();
    await until(() => it.landed.length === 2);
    assert.deepEqual(it.landed.toSorted(), ['R001kqvm-s01.error.txt', 'R001kqvm-s02.png']);
    assert.deepEqual(it.said, ['Asset Board gặp lỗi khi nhờ ChatGPT vẽ. Vẽ lại; vẫn lỗi thì đóng Asset Board rồi mở lại.'], 'its reason goes into Git, and nobody understands the other one');
  });
});

suite('one project, two servers', { concurrency: true }, () => {
  /** A program with the project open, and a ChatGPT that never finishes. Its page left long ago. */
  function program(t: TestContext, folder: string, alone: number) {
    const drawn: string[] = [];
    const account = () => ({ state: 'ready', account: null, plan: 'plus', company: null, who: 'a', pays: 'plan', used: 1, back: null }) as const;
    const chatgpt = (): ChatGpt => ({
      account, async look() {}, async signIn() {}, async stop() {}, write: () => Promise.reject(new Error('not asked here')),
      draw: ({ prompt }, signal) => { drawn.push(prompt); return new Promise((_, fail) => { signal.addEventListener('abort', () => fail(signal.reason as Error)); }); },
    });
    const project = openProject(folder, { readKey: '', opens: false, usual: 'chatgpt' }, () => {}, 60_000, { refresh: 40, retry: 30, dead: 200, alone }, chatgpt);
    later(t, () => project.stop());
    return { drawn, project };
  }
  const reader = { page: 'one', sent: () => {} };
  async function begin(t: TestContext, count: number, alone = 150) {
    const folder = tempFolder(t);
    const one = program(t, folder, alone);
    const { slug } = await one.project.createBoard(reader, 'Đồ chơi', null);
    await one.project.changeThing('one', `boards/${slug}`, () => one.project.boards.saveItems('one', slug, [item('Gấu', { id: 'gau' })]));
    const wanted = request('R001kqvm', ['gau'], { by: 'chatgpt', shots: Array.from({ length: count }, (_, n) => shot('R001kqvm', n + 1)) });
    await one.project.changeThing('one', `boards/${slug}`, () => one.project.boards.saveRequest('one', slug, wanted, 'để đọc'));
    await one.project.painting!.draw(slug, ['R001kqvm'], terms('plan', 'a'));
    return { ...one, folder, slug, lock: join(folder, 'asset-board', LOCK) };
  }

  test('whoever draws keeps the project, also while nobody looks at it', async (t) => {
    const it = await begin(t, 1);
    await sleep(600);
    assert.ok(existsSync(it.lock));
    await it.project.change(() => it.project.boards.remove(it.slug));
    it.project.painting!.leave(it.slug);
    await until(() => !existsSync(it.lock));
  });

  test('another one that has taken the project over draws what was not begun here', async (t) => {
    const it = await begin(t, AT_ONCE + 2);
    assert.equal(it.project.painting!.painter().drawing.length, AT_ONCE + 2);
    // This machine was asleep for a while, and by now somebody else is at it.
    const other = JSON.stringify({ pid: 1, host: 'may-khac', time: new Date(Date.now() + 60_000).toISOString() });
    await until(() => { writeFileSync(it.lock, other); return it.project.painting!.painter().drawing.length === AT_ONCE; });
    assert.equal(it.drawn.length, AT_ONCE);
  });
});
