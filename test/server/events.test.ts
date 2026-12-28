import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { appendFileSync, closeSync, mkdirSync, openSync, rmSync, statSync, utimesSync, writeFileSync, writeSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { answer } from '../../dev/fake-agent.mjs';
import { newStyle } from '../../src/core/board.ts';
import { createDisk } from '../../src/server/disk.ts';
import { createEvents } from '../../src/server/events.ts';
import { createInbox } from '../../src/server/inbox.ts';
import { LOCK } from '../../src/server/lock.ts';
import { isComplete, pictureType } from '../../src/server/pictures.ts';
import { createWatch } from '../../src/server/watch.ts';
import type { InboxFile, ServerEvent } from '../../src/shared/types.ts';
import { item, later, layout, listen, pageOf, png, request, serve, sleep, tempFolder, until } from './help.ts';

const JPEG = Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex');
/** RIFF, the length of what follows, WEBP and some data. */
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(12, 7)]);

/** A board on a server with two pages that listen. */
async function board(t: TestContext) {
  const server = await serve(t);
  const page = pageOf(server);
  await page.create('Đồ chơi');
  // Until that is no news any more.
  await sleep(400);
  const [mine, other] = [await listen(t, server, 'page-1'), await listen(t, server, 'page-2')];
  const home = join(server.project, 'asset-board/boards/do-choi');
  mkdirSync(join(home, 'inbox'), { recursive: true });
  return { server, page, mine, other, home, inbox: join(home, 'inbox') };
}
const inboxNames = (events: ServerEvent[]) => events.flatMap((event) => (event.type === 'inbox' ? [event.file.file] : []));

// Each test has a server and a folder of its own, and mostly waits.
suite('events', { concurrency: true }, () => {
  test('a page is greeted first, and the line is kept open', async (t) => {
    const server = await serve(t);
    const { answer: head, all } = await listen(t, server);
    await until(() => all.length);
    assert.deepEqual(all.map(({ type }) => type), ['hello']);
    const { program } = all[0] as { program?: string };
    assert.match(program!, /^[\da-f]{12}$/, 'which build it is');
    assert.deepEqual(['content-type', 'cache-control'].map((name) => head.headers.get(name)), ['text/event-stream; charset=utf-8', 'no-store']);

    const left: string[] = [];
    const events = createEvents((page) => left.push(page), 20);
    const host = createServer((_, response) => events.join('a', response, { type: 'hello', writer: true })).listen(0, '127.0.0.1');
    later(t, () => { events.stop(); host.close(); });
    await new Promise((done) => { host.once('listening', done); });
    const stream = (await fetch(`http://127.0.0.1:${(host.address() as AddressInfo).port}/`)).body!.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    while (text.split('\n\n').length < 5) {
      const { value, done } = await Promise.race([stream.read(), sleep(2000).then(() => ({ value: '', done: true }))]);
      assert.ok(!done, `only this came: ${text}`);
      text += value;
    }
    assert.match(text, /^data: \{"type":"hello","writer":true\}\n\n(:\n\n){3}/);
    assert.deepEqual([events.any(), events.has('a'), events.has('b')], [true, true, false]);
    await stream.cancel();
    await until(() => !events.any());
    assert.deepEqual([left, events.has('a')], [['a'], false]);
  });

  test('a finished picture is announced once, to every page', async (t) => {
    const { server, page, mine, other, inbox } = await board(t);
    await page.ok('PUT', '/api/boards/do-choi/items', [item('Gấu', { id: 'gau' }), item('Xe', { id: 'xe' })]);
    const shots = [1, 2, 3].map((n) => ({ ...request('R001', ['gau', 'xe']).shots[0]!, file: `R001-s0${n}.png` }));
    await page.ok('PUT', '/api/boards/do-choi/requests/R001', { request: request('R001', [], { shots }), text: 'vẽ đi' });
    const start = performance.now();
    await answer(server.project, { slug: 'do-choi', fail: (shot) => (shot.file.includes('s02') ? 'Hết lượt tạo ảnh' : null) });
    const { slug, file } = await mine.next('inbox');
    assert.ok(performance.now() - start > 350, 'not before the second look');
    const { size, mtimeMs } = statSync(join(inbox, file.file));
    assert.deepEqual([slug, file.size, file.modified], ['do-choi', size, mtimeMs]);
    const names = ['R001-s01.png', 'R001-s02.error.txt', 'R001-s03.png'];
    await until(() => inboxNames(mine.all).length === 3 && inboxNames(other.all).length === 3);
    await sleep(1000);
    assert.deepEqual([inboxNames(mine.all).sort(), inboxNames(other.all).sort()], [names, names]);
    assert.deepEqual((await page.ok<{ file: string }[]>('GET', '/api/boards/do-choi/inbox')).map((one) => one.file).sort(), names);
    const reason = await page.call('GET', '/api/boards/do-choi/inbox/R001-s02.error.txt');
    assert.deepEqual([reason.text, reason.headers.get('content-type')], ['Hết lượt tạo ảnh', 'text/plain; charset=utf-8']);

    // Drawn again after it was taken in: that is news.
    await page.ok('DELETE', '/api/boards/do-choi/inbox/R001-s01.png');
    await sleep(100);
    await answer(server.project);
    await until(() => inboxNames(mine.all).length === 4);
    assert.equal(inboxNames(mine.all)[3], 'R001-s01.png');
  });

  test('a picture that is still being written is left alone', async (t) => {
    const { page, mine, inbox } = await board(t);
    const list = async () => (await page.ok<{ file: string }[]>('GET', '/api/boards/do-choi/inbox')).map(({ file }) => file).sort();
    const whole = png(64, 64);
    writeFileSync(join(inbox, 'R001-s01.png'), whole.subarray(0, 100));
    writeFileSync(join(inbox, 'R001-s02.error.txt'), '');
    writeFileSync(join(inbox, 'R001-s03.webp'), WEBP.subarray(0, 20));
    writeFileSync(join(inbox, 'R001-s04.jpg'), JPEG.subarray(0, 12));
    for (const name of ['.ikame-images.json', '.R001-s05.png', 'R001-s05.png.tmp', 'ghi-chu.txt']) writeFileSync(join(inbox, name), whole);
    assert.deepEqual(await list(), []);
    for (let n = 0; n < 10; n++) { appendFileSync(join(inbox, 'R001-s01.png'), whole.subarray(100 + n, 101 + n)); await sleep(80); }
    assert.deepEqual([inboxNames(mine.all), await list()], [[], []]);

    writeFileSync(join(inbox, 'R001-s01.png'), whole);
    writeFileSync(join(inbox, 'R001-s02.error.txt'), 'Hết lượt');
    writeFileSync(join(inbox, 'R001-s03.webp'), WEBP);
    writeFileSync(join(inbox, 'R001-s04.jpg'), JPEG);
    const names = ['R001-s01.png', 'R001-s02.error.txt', 'R001-s03.webp', 'R001-s04.jpg'];
    assert.deepEqual(await list(), names, 'the list takes its second look by itself');
    await until(() => inboxNames(mine.all).length >= 4);
    await sleep(600);
    assert.deepEqual(inboxNames(mine.all).sort(), names);
    for (const [name, type] of [['R001-s03.webp', 'image/webp'], ['R001-s04.jpg', 'image/jpeg']]) {
      assert.equal((await page.call('GET', `/api/boards/do-choi/inbox/${name}`)).headers.get('content-type'), type);
    }
  });

  test('what nobody will finish any more is announced as broken', async (t) => {
    const { page, mine, inbox } = await board(t);
    const whole = png(64, 64);
    const put = (name: string, data: Buffer | string, ago = 46_000) => {
      writeFileSync(join(inbox, name), data);
      utimesSync(join(inbox, name), new Date(), new Date(Date.now() - ago));
    };
    put('R001-s01.png', whole.subarray(0, 100));
    put('R001-s02.error.txt', '');
    put('R001-s03.png', '{"error":"quota exceeded"}');
    put('R001-s04.png', whole);
    put('R001-s05.png', whole.subarray(0, 100), 30_000);
    // Whole, but nobody can take it.
    const large = openSync(join(inbox, 'R001-s06.png'), 'w');
    writeSync(large, whole);
    writeSync(large, whole, 0, whole.length, 41 * 1024 * 1024);
    closeSync(large);
    utimesSync(join(inbox, 'R001-s06.png'), new Date(), new Date(Date.now() - 46_000));

    const seen = (files: InboxFile[]) => files.map(({ file, broken }) => `${file} ${broken ?? 'whole'}`).sort();
    const news = () => mine.all.flatMap((event) => (event.type === 'inbox' ? [event.file] : []));
    const all = ['R001-s01.png true', 'R001-s02.error.txt true', 'R001-s03.png true', 'R001-s04.png whole', 'R001-s06.png true'];
    assert.deepEqual(seen(await page.ok('GET', '/api/boards/do-choi/inbox')), all);
    await until(() => news().length >= all.length);
    // The tool comes back to one of them, and one goes to the trash like any other.
    put('R001-s01.png', whole, 0);
    await until(() => news().length > all.length);
    assert.deepEqual(seen(news()), [...all, 'R001-s01.png whole'].sort());
    await page.ok('DELETE', '/api/boards/do-choi/inbox/R001-s03.png');
    assert.equal(((await page.ok('GET', '/api/boards/do-choi/inbox')) as InboxFile[]).length, 4);
  });

  test('a file from a clock that is ahead is given up as well', async (t) => {
    const project = tempFolder(t);
    const file = join(project, 'asset-board/boards/do-choi/inbox/R001-s01.png');
    mkdirSync(join(file, '..'), { recursive: true });
    writeFileSync(file, 'half');
    utimesSync(file, new Date(), new Date(Date.now() + 3_600_000));
    const found: InboxFile[] = [];
    const inbox = createInbox(createDisk(project, () => {}), async (_, one) => { found.push(one); return true; }, (error) => assert.fail(String(error)), 600);
    later(t, () => inbox.stop());
    const start = performance.now();
    await until(() => { inbox.look('do-choi'); return found.length; });
    assert.ok(performance.now() - start > 600);
    assert.deepEqual([found[0]!.file, found[0]!.broken], ['R001-s01.png', true]);
  });

  test('a file that is finished in the very moment of a look is announced once, as it is then', async (t) => {
    const project = tempFolder(t);
    const file = join(project, 'asset-board/boards/do-choi/inbox/R001-s01.png');
    mkdirSync(join(file, '..'), { recursive: true });
    const whole = png(64, 64);
    writeFileSync(file, whole.subarray(0, 100));
    const disk = createDisk(project, () => {});
    const start = performance.now();
    let written = false;
    /** Between listing the files and opening them, the tool writes the rest. */
    const marks: typeof disk.marks = async (...asked) => {
      const found = await disk.marks(...asked);
      if (!written && performance.now() - start > 500) { written = true; writeFileSync(file, whole); }
      return found;
    };
    const found: InboxFile[] = [];
    const inbox = createInbox({ ...disk, marks }, async (_, one) => { found.push(one); return true; }, (error) => assert.fail(String(error)));
    const looks = setInterval(() => inbox.look('do-choi'), 50);
    later(t, () => { clearInterval(looks); inbox.stop(); });
    await until(() => found.length);
    await sleep(600);
    assert.deepEqual(found, [{ file: 'R001-s01.png', size: whole.length, modified: statSync(file).mtimeMs }]);
  });

  test('a text that grows is announced when it has stopped growing', async (t) => {
    const { mine, inbox } = await board(t);
    const file = join(inbox, 'R001-s01.error.txt');
    for (let n = 0; n < 8; n++) { appendFileSync(file, 'Hết lượt. '); await sleep(120); }
    assert.deepEqual(inboxNames(mine.all), []);
    assert.equal((await mine.next('inbox')).file.size, Buffer.byteLength('Hết lượt. ') * 8);
    await sleep(600);
    assert.equal(inboxNames(mine.all).length, 1);
  });

  test('the folder is looked at in any case, also without news and before it exists', async (t) => {
    const home = join(tempFolder(t), 'asset-board');
    const count = { inbox: 0, files: 0, lock: 0 };
    const watch = createWatch(home, { inbox: () => { count.inbox++; }, files: () => { count.files++; }, lock: () => { count.lock++; } }, () => {}, 10);
    later(t, () => watch.stop());
    await until(() => count.inbox >= 5 && count.files >= 1);
    assert.equal(count.lock, 0);
    mkdirSync(home);
    await until(() => count.lock >= 1);
    watch.stop();
    const before = { ...count };
    watch.open();
    writeFileSync(join(home, LOCK), '');
    await sleep(150);
    assert.deepEqual(count, before, 'after the end it is silent');
  });

  test('a folder that is deleted while it is watched is looked for quietly, and watched again when it is back', async (t) => {
    const home = join(tempFolder(t), 'asset-board');
    mkdirSync(home);
    let locks = 0;
    const watch = createWatch(home, { inbox() {}, files() {}, lock: () => { locks++; } }, () => {}, 50);
    later(t, () => watch.stop());
    watch.open();
    await sleep(200);
    rmSync(home, { recursive: true, maxRetries: 5 });
    await sleep(300);
    const before = locks;
    await sleep(300);
    assert.ok(locks - before < 5, `${locks - before} looks at a folder that is not there`);
    mkdirSync(home);
    await until(() => locks > before);
  });

  test('how a whole picture is told from half of one', () => {
    const complete = (data: Buffer, from = 0) => isComplete(data.subarray(0, 16), data.subarray(Math.max(from, data.length - 4096)), data.length);
    const picture = png(64, 64);
    const padded = [Buffer.concat([picture, Buffer.from('tEXt after the end')]), Buffer.concat([JPEG, Buffer.alloc(3)])];
    for (const whole of [picture, JPEG, WEBP, ...padded]) assert.equal(complete(whole), true);
    for (const end of [1, 4, 11, 12, 40]) assert.equal(complete(picture.subarray(0, -end)), false, `PNG without its last ${end} bytes`);
    const others = ['', '<html>', 'GIF89a and more than that'].map((text) => Buffer.from(text));
    for (const half of [JPEG.subarray(0, -1), WEBP.subarray(0, -1), picture.subarray(0, 8), ...others]) assert.equal(complete(half), false);
    assert.deepEqual([picture, JPEG, WEBP, Buffer.from('%PDF-1.7 and more')].map(pictureType), ['image/png', 'image/jpeg', 'image/webp', null]);
  });

  test('a page hears what the others change, never what it changed itself', async (t) => {
    const { page, mine, other, server } = await board(t);
    const second = pageOf(server, 'page-2');
    const changes = (events: ServerEvent[]) => events.flatMap((event) => (event.type === 'changed' ? [event.slug] : []));

    // A burst is one message, or two when the computer is busy.
    const { board: first } = await page.load('do-choi');
    await Promise.all([
      page.ok('PUT', '/api/boards/do-choi/items', Array.from({ length: 30 }, (_, n) => item(`Món ${n}`, { id: `m${n}` }))),
      page.ok('PUT', '/api/boards/do-choi', { ...first, name: 'Đồ chơi gỗ' }),
      page.ok('PUT', '/api/boards/do-choi/requests/R001', { request: request('R001', ['m1']), text: '' }),
      page.ok('DELETE', '/api/boards/do-choi/items', ['m3']),
      page.ok('PUT', '/api/boards/do-choi/layout', layout(first, { v1: [0, 0] })),
      page.ok('PUT', '/api/boards/do-choi/images/a.png', png()),
    ]);
    await until(() => changes(other.all).length);
    await sleep(700);
    const burst = changes(other.all).length;
    assert.ok(burst < 3 && changes(mine.all).length === 0, `${burst} messages, ${changes(mine.all).length} to the page itself`);

    await second.load('do-choi');
    await second.ok('PUT', '/api/boards/do-choi/items', [item('Món 1', { id: 'm1', note: 'đỏ' })]);
    await until(() => changes(mine.all).length);
    // Both at once: each one hears of the other.
    await Promise.all([page, second].map((one, n) => one.ok('PUT', '/api/boards/do-choi/items', [item('Gấu', { id: `m${n}` })])));
    await until(() => changes(mine.all).length === 2 && changes(other.all).length === burst + 1);

    // Pictures that are moved, and nothing else.
    const told = changes(other.all).length;
    await page.load('do-choi');
    await page.ok('PUT', '/api/boards/do-choi/layout', layout(first, { v1: [500, 500] }));
    await until(() => changes(other.all).length === told + 1);
    assert.equal(changes(mine.all).length, 2);

    // A board that comes or goes, a new look of the style a board uses, and a style that no board uses.
    const style = newStyle('mem', 'Mềm');
    await page.ok('PUT', '/api/styles/mem', style);
    await page.ok('PUT', '/api/styles/cung', newStyle('cung', 'Cứng'));
    await page.create('Bếp', 'mem');
    await until(() => changes(other.all).at(-1) === 'bep');
    await sleep(400);
    const heard = changes(other.all).length;
    assert.ok(changes(other.all).includes(''));
    await page.ok('PUT', '/api/styles/mem', { ...style, rules: 'warm light' });
    await until(() => changes(other.all).length === heard + 1);
    await page.ok('DELETE', '/api/boards/bep');
    await until(() => changes(other.all).length === heard + 2);
    await sleep(400);
    assert.deepEqual([changes(mine.all).length, changes(other.all).slice(heard - 1)], [2, ['bep', 'bep', 'bep']]);
  });
});
